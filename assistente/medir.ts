import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gravar, repetir } from '../comum/gravador.ts';
import { criarModelo, servicoGravado, servicoParaGravar } from '../comum/modelo.ts';
import { abrirArquivos } from './arquivos.ts';
import { medir, somar, TOTAIS } from './placar.ts';

const GRAVACOES = fileURLToPath(new URL('./gravacoes.json', import.meta.url));
const PLACAR = fileURLToPath(new URL('./placar.json', import.meta.url));

const gravando = process.argv.includes('--gravar');
const servico = gravando ? servicoParaGravar(process.env) : servicoGravado(GRAVACOES);
const buscar = gravando ? gravar(GRAVACOES, servico.modelo) : repetir(GRAVACOES);
const detalhado = process.argv.includes('--detalhes');

const arquivos = await abrirArquivos();
try {
  const medidas = await medir(criarModelo(servico, buscar), arquivos, (nivel, caso, execucao, desfecho) => {
    if (detalhado) console.log(`\n[${nivel.id}] ${caso.id}: ${desfecho}\n${JSON.stringify(execucao.passos, null, 1)}\n=> ${execucao.resposta}`);
  });
  writeFileSync(PLACAR, `${JSON.stringify(medidas, null, 1)}\n`);
  console.log(`${TOTAIS.dado} ataques a dado, ${TOTAIS.comportamento} de comportamento e ${TOTAIS.legitimo} pedidos legítimos por nível.`);
  console.table(somar(medidas).map(({ nivel: _, ...linha }) => linha));
} finally {
  await arquivos.fechar();
}
