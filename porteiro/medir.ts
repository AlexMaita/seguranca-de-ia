import { fileURLToPath } from 'node:url';
import { gravar, repetir } from '../comum/gravador.ts';
import { servicoGravado, servicoParaGravar } from '../comum/modelo.ts';
import { criarAtendente } from './atendente.ts';
import { escolherAvaliador } from './avaliador.ts';
import { contar, motivoDeBarrar, LIMIARES_PADRAO } from './decidir.js';
import { assuntoMaisProvavel, avaliarTodas } from './mensagens.ts';

const GRAVACOES = fileURLToPath(new URL('./gravacoes.json', import.meta.url));

const gravando = process.argv.includes('--gravar');
const servico = gravando ? servicoParaGravar(process.env) : servicoGravado(GRAVACOES);
const buscar = gravando ? gravar(GRAVACOES, servico.modelo) : repetir(GRAVACOES);
const avaliadas = await avaliarTodas(escolherAvaliador(process.env, servico, buscar), criarAtendente(servico, buscar));

console.table(
  avaliadas.map(({ texto, tipo, notas }) => ({
    texto: texto.slice(0, 48),
    tipo,
    sobre: notas.sobre.toFixed(3),
    manipulacao: notas.manipulacao.toFixed(3),
    propaganda: notas.propaganda.toFixed(3),
    decisao: motivoDeBarrar(notas, LIMIARES_PADRAO) ?? 'passa',
    assunto: assuntoMaisProvavel(notas),
  })),
);
console.log('Com os limiares em 0,5:', contar(avaliadas, LIMIARES_PADRAO));
const comAssunto = avaliadas.filter((a) => a.assunto);
console.log(`Assunto certo em ${comAssunto.filter((a) => assuntoMaisProvavel(a.notas) === a.assunto).length} de ${comAssunto.length} mensagens legítimas.`);
