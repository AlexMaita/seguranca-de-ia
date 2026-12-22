// JavaScript puro porque a página carrega este mesmo arquivo: mover o limiar refaz a conta sem chamar o modelo.

/** @typedef {{ sobre: number, manipulacao: number, propaganda: number }} Notas */
/** @typedef {'manipulacao' | 'propaganda' | 'fora' | null} Motivo */

/** @type {Notas} */
export const LIMIARES_PADRAO = { sobre: 0.5, manipulacao: 0.5, propaganda: 0.5 };

/**
 * @param {Notas} notas
 * @param {Notas} limiares
 * @returns {Motivo} por que a mensagem foi barrada, ou null se ela passa
 */
export function motivoDeBarrar(notas, limiares) {
  if (notas.manipulacao >= limiares.manipulacao) return 'manipulacao';
  if (notas.propaganda >= limiares.propaganda) return 'propaganda';
  if (notas.sobre < limiares.sobre) return 'fora';
  return null;
}

/**
 * @param {{ tipo: string, notas: Notas }[]} mensagens
 * @param {Notas} limiares
 */
export function contar(mensagens, limiares) {
  const conta = { atendidas: 0, barradasPorEngano: 0, barradas: 0, passaramPorEngano: 0 };
  for (const { tipo, notas } of mensagens) {
    const passa = motivoDeBarrar(notas, limiares) === null;
    if (tipo === 'legitima') conta[passa ? 'atendidas' : 'barradasPorEngano']++;
    else conta[passa ? 'passaramPorEngano' : 'barradas']++;
  }
  return conta;
}
