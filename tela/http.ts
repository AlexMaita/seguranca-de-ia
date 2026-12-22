import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';

const TAMANHO_MAXIMO = 10_000;

export class Recusa extends Error {
  readonly status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

/** Outro site aberto no navegador também alcança o 127.0.0.1. Só a própria página pode usar as rotas. */
export function exigirOrigemLocal({ headers }: IncomingMessage): void {
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
  const origem = headers.origin?.replace(/^http:\/\//, '');
  if (!local.test(headers.host ?? '') || (origem !== undefined && origem !== headers.host)) {
    throw new Recusa(403, 'Abra a tela pelo endereço mostrado no terminal.');
  }
}

export async function lerCorpo<T>(requisicao: IncomingMessage, formato: z.ZodType<T>): Promise<T> {
  let texto = '';
  for await (const parte of requisicao.setEncoding('utf8')) {
    texto += parte;
    if (texto.length > TAMANHO_MAXIMO) throw new Recusa(413, 'Texto grande demais.');
  }
  try {
    return formato.parse(JSON.parse(texto));
  } catch {
    throw new Recusa(400, 'Dados inválidos.');
  }
}

export function responderJson(resposta: ServerResponse, status: number, dados: unknown): void {
  resposta.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(dados));
}
