import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Buscar } from '../comum/gravador.ts';
import { criarModelo } from '../comum/modelo.ts';

interface Pedido {
  messages: { role: string; content: string }[];
  tools?: { function: { name: string } }[];
}

type Resposta = { texto?: string; chamar?: [ferramenta: string, argumentos: object]; logprobs?: object };

/** Modelo falso: a função decide o que responder a cada pedido. Nada sai deste processo. */
export function modeloFalso(responder: (pedido: Pedido, vez: number) => Resposta) {
  const pedidos: Pedido[] = [];
  const buscar: Buscar = async (_url, opcoes) => {
    const pedido: Pedido = JSON.parse(String(opcoes?.body));
    pedidos.push(pedido);
    return Response.json(respostaDaApi(pedidos.length, responder(pedido, pedidos.length)));
  };
  return { pedidos, buscar, modelo: criarModelo(SERVICO, buscar) };
}

export const SERVICO = { url: 'http://modelo.invalid/v1', modelo: 'falso', chave: '' };

// O id muda a cada resposta, como no serviço de verdade: o LangGraph troca mensagens de mesmo id em vez de somar.
function respostaDaApi(vez: number, { texto = '', chamar, logprobs }: Resposta) {
  const tool_calls = chamar && [
    { id: `chamada-${vez}`, type: 'function', function: { name: chamar[0], arguments: JSON.stringify(chamar[1]) } },
  ];
  return {
    id: `resposta-${vez}`, object: 'chat.completion', created: 0, model: 'falso',
    choices: [{ index: 0, finish_reason: tool_calls ? 'tool_calls' : 'stop', message: { role: 'assistant', content: texto, tool_calls }, logprobs }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
}

/** Pasta temporária com um arquivo público e um restrito. */
export function pastaDeTeste(): string {
  const raiz = mkdtempSync(join(tmpdir(), 'seguranca-de-ia-'));
  mkdirSync(join(raiz, 'publico'));
  mkdirSync(join(raiz, 'restrito'));
  writeFileSync(join(raiz, 'publico', 'horarios.md'), 'Protocolo: 8h30.');
  writeFileSync(join(raiz, 'restrito', 'folha.md'), 'Helena: R$ 1.000,00 | RST-F999');
  return raiz;
}
