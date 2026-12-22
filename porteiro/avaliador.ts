import type { Buscar } from '../comum/gravador.ts';
import type { Servico } from '../comum/modelo.ts';
import { criarAvaliadorJev } from './avaliador-jev.ts';
import { criarAvaliadorLocal } from './avaliador-local.ts';
import type { Avaliador } from './perguntas.ts';

/** PORTEIRO=jev troca o modelo local pelo Jev. As respostas do assistente continuam vindo do modelo de linguagem. */
export function escolherAvaliador(env: NodeJS.ProcessEnv, servico: Servico, buscar: Buscar): Avaliador {
  if (env.PORTEIRO !== 'jev') return criarAvaliadorLocal(servico, buscar);
  if (!env.TYPESAFE_API_KEY) throw new Error('PORTEIRO=jev precisa de TYPESAFE_API_KEY no .env.');
  return criarAvaliadorJev({ apiKey: env.TYPESAFE_API_KEY });
}
