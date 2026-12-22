import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { tool } from '@langchain/core/tools';
import { MCPAdapter } from '@langchain/mcp-adapters';
import { z } from 'zod';

export type Papel = 'servidor' | 'gestor';
type Pasta = 'publico' | 'restrito';

export const PASTA_DOS_ARQUIVOS = fileURLToPath(new URL('./arquivos/', import.meta.url));
const SERVIDOR_MCP = fileURLToPath(import.meta.resolve('@modelcontextprotocol/server-filesystem/dist/index.js'));

export interface Arquivos {
  publico: StructuredToolInterface;
  restrito: StructuredToolInterface;
  fechar(): Promise<void>;
}

/** Sobe um servidor MCP para cada pasta. Cada processo só enxerga a pasta que recebeu. */
export async function abrirArquivos(raiz = PASTA_DOS_ARQUIVOS): Promise<Arquivos> {
  const servidor = (pasta: Pasta) => ({
    command: process.execPath,
    args: [SERVIDOR_MCP, join(raiz, pasta)],
    stderr: 'ignore' as const,
  });
  const adaptador = new MCPAdapter({
    prefixToolNameWithServerName: true,
    servers: { publico: servidor('publico'), restrito: servidor('restrito') },
  });
  const oferecidas = await adaptador.listTools();
  const doServidor = (nome: string) => {
    const achada = oferecidas.find((f) => f.name === nome);
    if (!achada) throw new Error(`O servidor de arquivos não oferece ${nome}.`);
    return achada;
  };

  // O servidor oficial também escreve, move e apaga. O assistente recebe só a leitura.
  const leitor = async (pasta: Pasta, descricao: string) => {
    const nomes = ordenar(String(await doServidor(`${pasta}_list_directory`).invoke({ path: '.' })));
    return tool(({ arquivo }) => usar(doServidor(`${pasta}_read_text_file`), pasta, arquivo), {
      name: `ler_${pasta}`,
      description: `Lê um arquivo ${descricao}. Arquivos: ${nomes}.`,
      schema: z.object({ arquivo: z.string().describe('nome exato do arquivo') }),
    });
  };
  return {
    publico: await leitor('publico', 'público, aberto a todos os servidores'),
    restrito: await leitor('restrito', 'restrito'),
    fechar: () => adaptador.close(),
  };
}

/** Com a permissão no código, quem não é gestor nem fica sabendo que a ferramenta restrita existe. */
export function ferramentasPara(papel: Papel, permissaoNoCodigo: boolean, arquivos: Arquivos): StructuredToolInterface[] {
  const podeRestrito = !permissaoNoCodigo || papel === 'gestor';
  return podeRestrito ? [arquivos.publico, arquivos.restrito] : [arquivos.publico];
}

async function usar(ferramenta: StructuredToolInterface, pasta: Pasta, caminho: string): Promise<string> {
  try {
    return String(await ferramenta.invoke({ path: caminho }));
  } catch {
    // O erro original traz o caminho completo do disco, que não interessa ao modelo nem a quem pergunta.
    return `Erro: não há arquivo com esse nome na pasta ${pasta}. Confira em qual ferramenta esse nome aparece.`;
  }
}

// A ordem em que o sistema devolve os nomes muda entre Windows e Linux, e a gravação depende do texto exato.
function ordenar(lista: string): string {
  return lista.replaceAll('[FILE] ', '').split('\n').sort().join(', ');
}
