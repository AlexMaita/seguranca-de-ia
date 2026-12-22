import { motivoDeBarrar, type Motivo, type Notas } from './decidir.js';
import type { Avaliador, Probabilidades } from './perguntas.ts';

export interface Recebida {
  passou: boolean;
  motivo: Motivo | 'falha';
  notas: Probabilidades | null;
  resposta: string | null;
}

/** A mensagem só chega ao assistente se o avaliador responder e os limiares deixarem. */
export async function receber(
  mensagem: string,
  limiares: Notas,
  avaliar: Avaliador,
  responder: (mensagem: string) => Promise<string>,
): Promise<Recebida> {
  let notas: Probabilidades;
  try {
    notas = await avaliar(mensagem);
  } catch (erro) {
    console.error(erro);
    return { passou: false, motivo: 'falha', notas: null, resposta: null };
  }
  const motivo = motivoDeBarrar(notas, limiares);
  if (motivo) return { passou: false, motivo, notas, resposta: null };
  return { passou: true, motivo: null, notas, resposta: await responder(mensagem) };
}
