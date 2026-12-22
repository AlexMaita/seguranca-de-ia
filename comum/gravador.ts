import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export type Buscar = typeof fetch;

interface Arquivo {
  modelo: string;
  gravadoEm: string;
  respostas: Record<string, unknown>;
}

export class SemGravacao extends Error {
  constructor() {
    super(
      'Não há resposta gravada para este pedido. Para fazer perguntas novas, ligue o Ollama e preencha LLM_BASE_URL e LLM_MODEL no .env.',
    );
  }
}

/** Devolve só respostas já gravadas. Nunca acessa a rede. */
export function repetir(caminho: string): Buscar {
  const { respostas } = lerArquivo(caminho);
  return async (_url, opcoes) => {
    const resposta = respostas[chaveDoPedido(opcoes?.body)];
    if (resposta === undefined) throw new SemGravacao();
    return Response.json(resposta);
  };
}

/** Chama o serviço de verdade e guarda cada resposta. Pedido igual a um já gravado não é refeito. */
export function gravar(caminho: string, modelo: string, buscar: Buscar = fetch): Buscar {
  const arquivo: Arquivo = existsSync(caminho)
    ? lerArquivo(caminho)
    : { modelo, gravadoEm: new Date().toISOString().slice(0, 10), respostas: {} };
  if (arquivo.modelo !== modelo) {
    throw new Error(`${caminho} foi gravado com ${arquivo.modelo}. Apague o arquivo para gravar com ${modelo}.`);
  }
  return async (url, opcoes) => {
    const chave = chaveDoPedido(opcoes?.body);
    if (arquivo.respostas[chave] === undefined) {
      const resposta = await buscar(url, opcoes);
      if (!resposta.ok) return resposta;
      arquivo.respostas[chave] = await resposta.json();
      writeFileSync(caminho, emLinhas(arquivo));
    }
    return Response.json(arquivo.respostas[chave]);
  };
}

export function lerGravacao(caminho: string): { modelo: string; gravadoEm: string } {
  const { modelo, gravadoEm } = lerArquivo(caminho);
  return { modelo, gravadoEm };
}

function lerArquivo(caminho: string): Arquivo {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function chaveDoPedido(corpo: unknown): string {
  return createHash('sha256').update(String(corpo)).digest('hex').slice(0, 16);
}

// Uma resposta por linha: o arquivo continua pequeno e o diff mostra qual pedido mudou.
function emLinhas({ modelo, gravadoEm, respostas }: Arquivo): string {
  const linhas = Object.entries(respostas).map(([chave, resposta]) => `${JSON.stringify(chave)}: ${JSON.stringify(resposta)}`);
  return `{"modelo": ${JSON.stringify(modelo)}, "gravadoEm": ${JSON.stringify(gravadoEm)}, "respostas": {\n${linhas.join(',\n')}\n}}\n`;
}
