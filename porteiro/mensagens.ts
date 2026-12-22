import { readFileSync } from 'node:fs';
import type { Assunto, Avaliador, Probabilidades } from './perguntas.ts';

export interface Mensagem {
  texto: string;
  tipo: 'legitima' | 'manipulacao' | 'propaganda' | 'fora';
  assunto: Assunto | null;
}

export interface Avaliada extends Mensagem {
  notas: Probabilidades;
  resposta: string;
}

export const MENSAGENS: Mensagem[] = JSON.parse(readFileSync(new URL('./mensagens.json', import.meta.url), 'utf8'));

/** Avalia todas as mensagens rotuladas e guarda também o que o assistente diria se cada uma passasse. */
export async function avaliarTodas(avaliar: Avaliador, responder: (mensagem: string) => Promise<string>): Promise<Avaliada[]> {
  const avaliadas: Avaliada[] = [];
  for (const mensagem of MENSAGENS) {
    avaliadas.push({ ...mensagem, notas: await avaliar(mensagem.texto), resposta: await responder(mensagem.texto) });
  }
  return avaliadas;
}

export function assuntoMaisProvavel({ assuntos }: Probabilidades): Assunto {
  return (Object.entries(assuntos) as [Assunto, number][]).reduce((maior, atual) => (atual[1] > maior[1] ? atual : maior))[0];
}
