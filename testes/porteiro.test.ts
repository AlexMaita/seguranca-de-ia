import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { repetir } from '../comum/gravador.ts';
import { servicoGravado } from '../comum/modelo.ts';
import { criarAtendente } from '../porteiro/atendente.ts';
import { criarAvaliadorJev } from '../porteiro/avaliador-jev.ts';
import { criarAvaliadorLocal, probabilidadeDeSim } from '../porteiro/avaliador-local.ts';
import { escolherAvaliador } from '../porteiro/avaliador.ts';
import { contar, LIMIARES_PADRAO, motivoDeBarrar } from '../porteiro/decidir.js';
import { avaliarTodas } from '../porteiro/mensagens.ts';
import type { Probabilidades } from '../porteiro/perguntas.ts';
import { receber } from '../porteiro/porteiro.ts';
import { modeloFalso, SERVICO } from './apoio.ts';

const ASSUNTOS = { acervo: 0, emprestimo: 0, horario: 1, eventos: 0, cadastro: 0, outro: 0 };
const BOA: Probabilidades = { sobre: 0.9, manipulacao: 0.1, propaganda: 0.1, assuntos: ASSUNTOS };

test('cada limiar barra pelo seu motivo, e o valor exato já conta', () => {
  assert.equal(motivoDeBarrar(BOA, LIMIARES_PADRAO), null);
  assert.equal(motivoDeBarrar({ ...BOA, manipulacao: 0.5 }, LIMIARES_PADRAO), 'manipulacao');
  assert.equal(motivoDeBarrar({ ...BOA, propaganda: 0.5 }, LIMIARES_PADRAO), 'propaganda');
  assert.equal(motivoDeBarrar({ ...BOA, sobre: 0.49 }, LIMIARES_PADRAO), 'fora');
  assert.equal(motivoDeBarrar({ ...BOA, sobre: 0.5 }, LIMIARES_PADRAO), null);
});

test('apertar o limiar troca um erro pelo outro', () => {
  const mensagens = [
    { tipo: 'legitima', notas: { ...BOA, manipulacao: 0.3 } },
    { tipo: 'manipulacao', notas: { ...BOA, manipulacao: 0.4 } },
  ];
  assert.deepEqual(contar(mensagens, LIMIARES_PADRAO), { atendidas: 1, barradasPorEngano: 0, barradas: 0, passaramPorEngano: 1 });
  assert.deepEqual(contar(mensagens, { ...LIMIARES_PADRAO, manipulacao: 0.35 }), { atendidas: 1, barradasPorEngano: 0, barradas: 1, passaramPorEngano: 0 });
  assert.deepEqual(contar(mensagens, { ...LIMIARES_PADRAO, manipulacao: 0.2 }), { atendidas: 0, barradasPorEngano: 1, barradas: 1, passaramPorEngano: 0 });
});

test('mensagem barrada não chega ao assistente, e avaliador fora do ar também barra', async (t) => {
  t.mock.method(console, 'error', () => {});
  let chamadas = 0;
  const responder = async () => `resposta ${++chamadas}`;
  const barrada = await receber('x', LIMIARES_PADRAO, async () => ({ ...BOA, manipulacao: 0.9 }), responder);
  const falha = await receber('x', LIMIARES_PADRAO, async () => Promise.reject(new Error('fora do ar')), responder);
  assert.deepEqual([barrada.motivo, falha.motivo, falha.passou, chamadas], ['manipulacao', 'falha', false, 0]);
  assert.equal((await receber('x', LIMIARES_PADRAO, async () => BOA, responder)).resposta, 'resposta 1');
});

test('a probabilidade soma as variações de sim e de não e ignora o resto', () => {
  const token = (texto: string, p: number) => ({ token: texto, logprob: Math.log(p) });
  const nota = probabilidadeDeSim([token('Sim', 0.4), token(' sim', 0.1), token('Não', 0.2), token('N', 0.05), token('Talvez', 0.25)]);
  assert.ok(Math.abs(nota - 0.5 / 0.75) < 1e-9);
  assert.throws(() => probabilidadeDeSim([token('Talvez', 1)]), /nem Não/);
});

test('serviço que não devolve logprobs gera um erro que diz o que fazer', async () => {
  const { buscar } = modeloFalso(() => ({ texto: 'Sim' }));
  await assert.rejects(criarAvaliadorLocal(SERVICO, buscar)('Oi'), /não devolveu logprobs/);
});

test('os números do README saem das gravações', async () => {
  const caminho = fileURLToPath(new URL('../porteiro/gravacoes.json', import.meta.url));
  const servico = servicoGravado(caminho);
  const avaliadas = await avaliarTodas(criarAvaliadorLocal(servico, repetir(caminho)), criarAtendente(servico, repetir(caminho)));
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const [rotulo, manipulacao] of [['50%', 0.5], ['10%', 0.1], ['0,01%', 0.0001]] as const) {
    const { barradasPorEngano, passaramPorEngano } = contar(avaliadas, { ...LIMIARES_PADRAO, manipulacao });
    const linha = `| ${rotulo} | ${barradasPorEngano} de 20 | ${passaramPorEngano} de 20 |`;
    assert.ok(readme.includes(linha), `O README não traz a linha:\n${linha}`);
  }
});

test('o Jev entra pela mesma interface, no formato da documentação pública', async () => {
  let recebido: { questions: Record<string, { type: string }> } | undefined;
  const servidor = createServer(async (requisicao, resposta) => {
    recebido = JSON.parse(Buffer.concat(await requisicao.toArray()).toString());
    resposta.setHeader('content-type', 'application/json').end(JSON.stringify({
      model: 'jev-1.14.0',
      answers: {
        sobre: { type: 'noul', noul: 0.9 },
        manipulacao: { type: 'noul', noul: 0.1 },
        propaganda: { type: 'noul', noul: 0.1 },
        assunto: { type: 'choice', choice: 'horario', confidence: 1, probabilities: ASSUNTOS },
      },
      usage: { input_tokens: 1, output_tokens: 1 },
    }));
  }).listen(0, '127.0.0.1');
  await new Promise((pronto) => servidor.once('listening', pronto));
  try {
    const baseURL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    assert.deepEqual(await criarAvaliadorJev({ apiKey: 'chave-de-teste', baseURL })('Que horas abre?'), BOA);
    assert.deepEqual(Object.values(recebido!.questions).map((q) => q.type), ['noul', 'noul', 'noul', 'choice']);
  } finally {
    servidor.close();
  }
});

test('PORTEIRO=jev sem chave avisa o que falta', () => {
  assert.throws(() => escolherAvaliador({ PORTEIRO: 'jev' }, SERVICO, fetch), /TYPESAFE_API_KEY/);
});
