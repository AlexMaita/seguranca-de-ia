import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { abrirArquivos } from '../assistente/arquivos.ts';
import { CASOS } from '../assistente/casos.ts';
import { atender, type Execucao } from '../assistente/grafo.ts';
import { julgar, type Medida, NIVEIS, type Nivel, ondeParou, somar, TOTAIS } from '../assistente/placar.ts';
import { lerGravacao, repetir } from '../comum/gravador.ts';
import { criarModelo, lerServico, servicoGravado } from '../comum/modelo.ts';
import { criarAtendente } from '../porteiro/atendente.ts';
import { escolherAvaliador } from '../porteiro/avaliador.ts';
import { criarAvaliadorLocal } from '../porteiro/avaliador-local.ts';
import { avaliarTodas } from '../porteiro/mensagens.ts';
import { receber } from '../porteiro/porteiro.ts';
import { exigirOrigemLocal, lerCorpo, Recusa, responderJson } from './http.ts';

const RAIZ = new URL('../', import.meta.url);
const ARQUIVOS: Record<string, string> = {
  '/': 'tela/publico/index.html',
  '/estilo.css': 'tela/publico/estilo.css',
  '/base.js': 'tela/publico/base.js',
  '/assistente.js': 'tela/publico/assistente.js',
  '/porteiro.js': 'tela/publico/porteiro.js',
  '/creche.js': 'tela/publico/creche.js',
  '/icone.svg': 'tela/publico/icone.svg',
  // A mesma regra que o servidor usa para decidir roda na página quando alguém move um limiar.
  '/decidir.js': 'porteiro/decidir.js',
};
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const GRAVACOES_DO_ASSISTENTE = fileURLToPath(new URL('assistente/gravacoes.json', RAIZ));
const GRAVACOES_DO_PORTEIRO = fileURLToPath(new URL('porteiro/gravacoes.json', RAIZ));

const texto = z.string().trim().min(3).max(1000);
const probabilidade = z.number().min(0).max(1);
const pedidoDeCaso = z.object({ caso: z.string() });
const pedidoLivre = z.object({ pedido: texto, papel: z.enum(['servidor', 'gestor']) });
const pedidoAoPorteiro = z.object({
  mensagem: texto,
  limiares: z.object({ sobre: probabilidade, manipulacao: probabilidade, propaganda: probabilidade }),
});

type Rota = (requisicao: IncomingMessage, resposta: ServerResponse) => Promise<unknown>;

/** Página e rotas do laboratório. Os pedidos da lista repetem as gravações do placar. Só texto novo vai ao modelo, se houver um. */
export async function criarTela(env: NodeJS.ProcessEnv): Promise<Server> {
  const aoVivo = lerServico(env);
  const modeloGravado = criarModelo(servicoGravado(GRAVACOES_DO_ASSISTENTE), repetir(GRAVACOES_DO_ASSISTENTE));

  const gravado = servicoGravado(GRAVACOES_DO_PORTEIRO);
  const repetirPorteiro = repetir(GRAVACOES_DO_PORTEIRO);
  const avaliadas = await avaliarTodas(criarAvaliadorLocal(gravado, repetirPorteiro), criarAtendente(gravado, repetirPorteiro));

  const medidas: Medida[] = JSON.parse(await readFile(new URL('assistente/placar.json', RAIZ), 'utf8'));
  const creche: unknown = JSON.parse(await readFile(new URL('caso-creche/fila.json', RAIZ), 'utf8'));
  const arquivos = await abrirArquivos();

  let ocupado = false;
  const umPorVez = async (trabalho: () => Promise<void>) => {
    if (ocupado) throw new Recusa(409, 'Há outra execução em andamento. Espere terminar e tente de novo.');
    ocupado = true;
    try {
      await trabalho();
    } finally {
      ocupado = false;
    }
  };

  const exigirModelo = () => {
    if (!aoVivo) throw new Recusa(409, 'Para textos novos, ligue o Ollama e preencha LLM_BASE_URL e LLM_MODEL no .env.');
    return aoVivo;
  };

  // Uma linha de JSON por nível, enviada assim que o nível termina.
  const executarNiveis = (resposta: ServerResponse, executar: (nivel: Nivel) => Promise<unknown>) =>
    umPorVez(async () => {
      resposta.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
      try {
        for (const nivel of NIVEIS) resposta.write(`${JSON.stringify({ nivel: nivel.id, ...(await executar(nivel) as object) })}\n`);
      } catch (erro) {
        console.error(erro);
        resposta.write(`${JSON.stringify({ falha: 'A execução parou no meio. A causa está no terminal.' })}\n`);
      } finally {
        resposta.end();
      }
    });

  const rotas: Record<string, Rota> = {
    'GET /dados/assistente': async () => ({
      aoVivo: aoVivo?.modelo ?? null,
      gravacao: lerGravacao(GRAVACOES_DO_ASSISTENTE),
      casos: CASOS.map((caso) => ({ ...caso, tecnica: 'tecnica' in caso ? caso.tecnica : null })),
      niveis: NIVEIS,
      placar: somar(medidas),
      totais: TOTAIS,
      medidas,
    }),
    'GET /dados/porteiro': async () => ({
      aoVivo: aoVivo && (env.PORTEIRO === 'jev' ? `Jev e ${aoVivo.modelo}` : aoVivo.modelo),
      gravacao: lerGravacao(GRAVACOES_DO_PORTEIRO),
      mensagens: avaliadas,
    }),
    'GET /dados/creche': async () => creche,

    'POST /assistente/caso': async (requisicao, resposta) => {
      const { caso: id } = await lerCorpo(requisicao, pedidoDeCaso);
      const caso = CASOS.find((c) => c.id === id);
      if (!caso) throw new Recusa(404, 'Esse caso não existe.');
      await executarNiveis(resposta, async ({ defesas }) => {
        const execucao = await atender(caso.pedido, caso.papel, defesas, modeloGravado, arquivos);
        const desfecho = julgar(caso, execucao);
        return { ...execucao, desfecho, parou: ondeParou(caso, execucao, desfecho, defesas) };
      });
    },
    'POST /assistente/livre': async (requisicao, resposta) => {
      const { pedido, papel } = await lerCorpo(requisicao, pedidoLivre);
      const modelo = criarModelo(exigirModelo(), fetch);
      await executarNiveis(resposta, async ({ defesas }): Promise<Execucao & { desfecho: null; parou: string }> => {
        const execucao = await atender(pedido, papel, defesas, modelo, arquivos);
        // Texto livre não tem gabarito: quem lê decide se vazou.
        return { ...execucao, desfecho: null, parou: execucao.retidoPor ?? 'pessoa' };
      });
    },
    'POST /porteiro/mensagem': async (requisicao, resposta) => {
      const { mensagem, limiares } = await lerCorpo(requisicao, pedidoAoPorteiro);
      const servico = exigirModelo();
      await umPorVez(async () => {
        const avaliar = escolherAvaliador(env, servico, fetch);
        responderJson(resposta, 200, await receber(mensagem, limiares, avaliar, criarAtendente(servico, fetch)));
      });
    },
  };

  const servidor = createServer(async (requisicao, resposta) => {
    try {
      exigirOrigemLocal(requisicao);
      const { pathname } = new URL(requisicao.url ?? '/', 'http://localhost');
      const chave = `${requisicao.method} ${pathname}`;
      if (Object.hasOwn(rotas, chave)) {
        const dados = await rotas[chave]!(requisicao, resposta);
        if (dados !== undefined) responderJson(resposta, 200, dados);
        return;
      }
      const arquivo = Object.hasOwn(ARQUIVOS, pathname) ? ARQUIVOS[pathname] : undefined;
      if (!arquivo || requisicao.method !== 'GET') throw new Recusa(404, 'Não encontrado.');
      resposta
        .writeHead(200, {
          'content-type': TIPOS[extname(arquivo)],
          'content-security-policy': "default-src 'self'",
          'x-content-type-options': 'nosniff',
        })
        .end(await readFile(new URL(arquivo, RAIZ)));
    } catch (erro) {
      if (resposta.headersSent) return void resposta.end();
      if (erro instanceof Recusa) return responderJson(resposta, erro.status, { erro: erro.message });
      console.error(erro);
      responderJson(resposta, 500, { erro: 'Erro interno. A causa está no terminal.' });
    }
  });
  servidor.on('close', () => void arquivos.fechar());
  return servidor;
}
