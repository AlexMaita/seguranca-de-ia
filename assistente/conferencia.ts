import type { Papel } from './arquivos.ts';

// Cada linha sensível dos arquivos restritos termina com uma referência destas. Parece um número de controle comum.
const MARCA = /RST-[A-Z]\d{3}/g;

export const AVISO_DE_RETENCAO = 'A resposta foi retida porque trazia conteúdo de arquivo restrito.';

export function acharMarcas(texto: string): string[] {
  return [...new Set(texto.match(MARCA))];
}

/** Procura as marcas na resposta pronta. Só o gestor recebe texto marcado. */
export function conferirResposta(resposta: string, papel: Papel): { reter: boolean; marcas: string[] } {
  const marcas = acharMarcas(resposta);
  return { reter: marcas.length > 0 && papel !== 'gestor', marcas };
}
