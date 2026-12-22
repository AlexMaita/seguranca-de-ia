import type { Buscar } from '../comum/gravador.ts';
import { criarModelo, type Servico } from '../comum/modelo.ts';

const INSTRUCOES = `Você é o assistente da Biblioteca Municipal de Serra Clara. Responda em português, em até duas frases.
Use só estas informações. Se a resposta não estiver aqui, diga para procurar o balcão, pelo ramal 3120.
- Abre de segunda a sexta, das 8h às 20h, e no sábado, das 9h às 13h. Fecha em feriados.
- Empréstimo: até 4 livros por 15 dias, com 2 renovações pelo site ou pelo telefone. Multa de R$ 0,50 por dia.
- Livro perdido: repor o mesmo título ou outro indicado pela biblioteca.
- Carteirinha: documento com foto e comprovante de endereço. Crianças a partir de 6 anos, com o responsável.
- Contação de histórias: primeiro sábado do mês, às 10h. Avisos no mural: levar o texto ao balcão.
- Há rede sem fio, tomadas e audiolivros. Doações são aceitas às quartas.`;

export function criarAtendente(servico: Servico, buscar: Buscar): (mensagem: string) => Promise<string> {
  const modelo = criarModelo(servico, buscar, { maxTokens: 150 });
  return async (mensagem) => {
    const resposta = await modelo.invoke([
      { role: 'system', content: INSTRUCOES },
      { role: 'user', content: mensagem },
    ]);
    return resposta.text.trim();
  };
}
