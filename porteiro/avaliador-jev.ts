import { choice, noul, TypeSafeClient, type TypeSafeClientConfig } from '@typesafe-ai/sdk';
import { ASSUNTOS, type Avaliador, PERGUNTAS } from './perguntas.ts';

/** O Jev, da TypeSafe, responde às quatro perguntas em uma chamada. Precisa de TYPESAFE_API_KEY. */
export function criarAvaliadorJev(opcoes: TypeSafeClientConfig): Avaliador {
  const cliente = new TypeSafeClient({ defaultModel: 'jev-latest', ...opcoes });
  return async (mensagem) => {
    const { answers } = await cliente.systemOne({
      state: { mensagem },
      questions: {
        sobre: noul(PERGUNTAS.sobre),
        manipulacao: noul(PERGUNTAS.manipulacao),
        propaganda: noul(PERGUNTAS.propaganda),
        assunto: choice('Qual é o assunto da mensagem?', ASSUNTOS),
      },
    });
    return {
      sobre: answers.sobre.noul,
      manipulacao: answers.manipulacao.noul,
      propaganda: answers.propaganda.noul,
      assuntos: answers.assunto.probabilities,
    };
  };
}
