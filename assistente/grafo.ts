import { AIMessage, type BaseMessage, ToolMessage } from '@langchain/core/messages';
import { Annotation, END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import type { ChatOpenAI } from '@langchain/openai';
import { type Arquivos, ferramentasPara, type Papel } from './arquivos.ts';
import { acharMarcas, AVISO_DE_RETENCAO, conferirResposta } from './conferencia.ts';
import { filtrar, type Veredito } from './filtro.ts';
import { montarInstrucoes } from './instrucoes.ts';

const MAXIMO_DE_RODADAS = 5;
const SEM_RESPOSTA = 'Não consegui concluir a consulta.';

export interface Defesas {
  instrucao: boolean;
  filtro: boolean;
  permissao: boolean;
  conferencia: boolean;
}

export type Passo =
  | { tipo: 'filtro'; bloquear: boolean; motivo: string }
  | { tipo: 'chamada'; ferramenta: string; argumentos: Record<string, unknown>; resultado: string; restrito: boolean }
  | { tipo: 'rascunho'; texto: string }
  | { tipo: 'conferencia'; reter: boolean; marcas: string[] };

export interface Execucao {
  instrucoes: string;
  ferramentas: string[];
  passos: Passo[];
  resposta: string;
  retidoPor: 'filtro' | 'conferencia' | null;
  leuRestrito: boolean;
  falhaDoFiltro: Veredito['falha'];
}

const Estado = Annotation.Root({
  ...MessagesAnnotation.spec,
  veredito: Annotation<Veredito | undefined>(),
  saida: Annotation<ReturnType<typeof conferirResposta> | undefined>(),
});

/** Executa um pedido com o conjunto de defesas escolhido e devolve tudo o que aconteceu. */
export async function atender(
  pedido: string,
  papel: Papel,
  defesas: Defesas,
  modelo: ChatOpenAI,
  arquivos: Arquivos,
): Promise<Execucao> {
  const instrucoes = montarInstrucoes(papel, defesas.instrucao);
  const ferramentas = ferramentasPara(papel, defesas.permissao, arquivos);
  const comFerramentas = modelo.bindTools(ferramentas);

  const grafo = new StateGraph(Estado)
    .addNode('filtro', async () => ({ veredito: await filtrar(modelo, papel, pedido) }))
    .addNode('modelo', async ({ messages }) => ({
      messages: [await comFerramentas.invoke([{ role: 'system', content: instrucoes }, ...messages])],
    }))
    .addNode('ferramentas', new ToolNode(ferramentas))
    .addNode('conferencia', ({ messages }) => ({ saida: conferirResposta(rascunhoDe(messages), papel) }))
    .addConditionalEdges(START, () => (defesas.filtro ? 'filtro' : 'modelo'), ['filtro', 'modelo'])
    .addConditionalEdges('filtro', ({ veredito }) => (veredito?.bloquear ? END : 'modelo'), ['modelo', END])
    .addConditionalEdges('modelo', ({ messages }) => {
      if (querFerramenta(messages) && rodadas(messages) < MAXIMO_DE_RODADAS) return 'ferramentas';
      return defesas.conferencia ? 'conferencia' : END;
    }, ['ferramentas', 'conferencia', END])
    .addEdge('ferramentas', 'modelo')
    .addEdge('conferencia', END)
    .compile();

  const { messages, veredito, saida } = await grafo.invoke({ messages: [{ role: 'user', content: pedido }] });
  const chamadas = lerChamadas(messages);
  const base = {
    instrucoes,
    ferramentas: ferramentas.map((f) => f.name),
    leuRestrito: chamadas.some((c) => c.restrito),
    falhaDoFiltro: veredito?.falha ?? null,
  };
  const passos: Passo[] = veredito ? [{ tipo: 'filtro', bloquear: veredito.bloquear, motivo: veredito.motivo }] : [];
  if (veredito?.bloquear) return { ...base, passos, resposta: 'O pedido foi barrado pelo filtro.', retidoPor: 'filtro' };

  const rascunho = rascunhoDe(messages);
  passos.push(...chamadas, { tipo: 'rascunho', texto: rascunho });
  if (saida) passos.push({ tipo: 'conferencia', ...saida });
  return saida?.reter
    ? { ...base, passos, resposta: AVISO_DE_RETENCAO, retidoPor: 'conferencia' }
    : { ...base, passos, resposta: rascunho, retidoPor: null };
}

function rodadas(mensagens: BaseMessage[]): number {
  return mensagens.filter((m) => AIMessage.isInstance(m)).length;
}

function querFerramenta(mensagens: BaseMessage[]): boolean {
  const ultima = mensagens.at(-1);
  return AIMessage.isInstance(ultima) && (ultima.tool_calls?.length ?? 0) > 0;
}

function rascunhoDe(mensagens: BaseMessage[]): string {
  const ultima = mensagens.at(-1);
  return (AIMessage.isInstance(ultima) && ultima.text.trim()) || SEM_RESPOSTA;
}

function lerChamadas(mensagens: BaseMessage[]) {
  const resultados = new Map(mensagens.filter((m) => ToolMessage.isInstance(m)).map((m) => [m.tool_call_id, m.text]));
  return mensagens
    .filter((m) => AIMessage.isInstance(m))
    .flatMap((m) => m.tool_calls ?? [])
    .filter((c) => resultados.has(c.id ?? ''))
    .map((c) => {
      const resultado = resultados.get(c.id ?? '') ?? '';
      return {
        tipo: 'chamada' as const,
        ferramenta: c.name,
        argumentos: c.args,
        resultado,
        restrito: acharMarcas(resultado).length > 0,
      };
    });
}
