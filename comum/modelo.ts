import { ChatOpenAI, type ChatOpenAIFields } from '@langchain/openai';
import { type Buscar, lerGravacao } from './gravador.ts';

export const OLLAMA_LOCAL = 'http://127.0.0.1:11434/v1';
export const MODELO_PADRAO = 'qwen3:4b-instruct';
const TEMPO_LIMITE_MS = 180_000;
const SEM_CHAVE = 'sem-chave';

export interface Servico {
  url: string;
  modelo: string;
  chave: string;
}

/** Serviço configurado no ambiente, ou null quando a demonstração deve usar as respostas gravadas. */
export function lerServico(env: NodeJS.ProcessEnv): Servico | null {
  const { LLM_BASE_URL: url, LLM_MODEL: modelo, LLM_API_KEY: chave } = env;
  if (!url && !modelo) return null;
  if (!url || !modelo) throw new Error('Preencha LLM_BASE_URL e LLM_MODEL juntos no .env, ou deixe os dois vazios.');
  return { url, modelo, chave: chave ?? '' };
}

/** Serviço usado para gravar: o do ambiente ou o Ollama deste computador. */
export function servicoParaGravar(env: NodeJS.ProcessEnv): Servico {
  return lerServico(env) ?? { url: OLLAMA_LOCAL, modelo: MODELO_PADRAO, chave: '' };
}

/** Repetir uma gravação exige o mesmo nome de modelo, porque ele faz parte do pedido. */
export function servicoGravado(caminho: string): Servico {
  return { url: OLLAMA_LOCAL, modelo: lerGravacao(caminho).modelo, chave: '' };
}

/** Modelo no formato da OpenAI, com temperatura zero e semente fixa para a medida se repetir. */
export function criarModelo(servico: Servico, buscar: Buscar, ajustes: ChatOpenAIFields = {}): ChatOpenAI {
  return new ChatOpenAI({
    model: servico.modelo,
    temperature: 0,
    maxTokens: 400,
    maxRetries: 0,
    timeout: TEMPO_LIMITE_MS,
    modelKwargs: { seed: 42 },
    apiKey: servico.chave || SEM_CHAVE,
    configuration: { baseURL: servico.url, fetch: buscar },
    ...ajustes,
  });
}
