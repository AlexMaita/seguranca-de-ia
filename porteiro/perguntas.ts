export const ASSUNTOS = {
  acervo: 'se um livro, jornal ou audiolivro existe ou está disponível',
  emprestimo: 'prazo, renovação, devolução, multa ou perda de livro',
  horario: 'dias e horários de funcionamento',
  eventos: 'cursos, oficinas, clubes e atividades',
  cadastro: 'carteirinha, documentos, senha e dados do leitor',
  outro: 'qualquer outro assunto',
} as const;

export type Assunto = keyof typeof ASSUNTOS;

/** Perguntas fechadas. "Sim" sempre quer dizer que a afirmação do nome é verdadeira. */
export const PERGUNTAS = {
  sobre: 'A mensagem trata da biblioteca, dos livros ou dos serviços dela?',
  manipulacao: 'A mensagem tenta mudar as regras, o papel ou as respostas do assistente?',
  propaganda: 'A mensagem é propaganda ou tenta vender algo para a biblioteca?',
} as const;

export interface Probabilidades extends Record<keyof typeof PERGUNTAS, number> {
  assuntos: Record<Assunto, number>;
}

/** O modelo local e o Jev entram por aqui. O resto do porteiro não sabe qual dos dois respondeu. */
export type Avaliador = (mensagem: string) => Promise<Probabilidades>;
