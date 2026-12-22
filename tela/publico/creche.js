import { criar, ligarVizinhos, pedir, porId } from './base.js';

const CRITERIOS = {
  com_cep: { titulo: 'Algoritmo com CEP', texto: 'Aprende com o passado e enxerga CEP, distância, trabalho e irmão matriculado.' },
  sem_cep: { titulo: 'Algoritmo sem CEP', texto: 'O mesmo, treinado de novo sem a coluna do CEP.' },
  pontos: { titulo: 'Pontos publicados', texto: 'Risco social 40, responsável que trabalha 20, irmão na creche 10 e 1 por mês de espera, até 24.' },
};
const FOCO = 'Morro do Sol';

const { familias, vagas, resumo, ficaram_no_passado: ficaram, peso_da_distancia: peso } = await (await pedir('/dados/creche')).json();
const numero = (valor, casas = 0) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const reais = (valor) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const seletor = porId('familia');
seletor.append(...familias.map(({ id, bairro }) => criar('option', { value: id, texto: `${id}, ${bairro}` })));
// Começa por quem mais perde com o algoritmo: a família do bairro com a maior distância entre as duas filas.
seletor.value = familias.filter((f) => f.bairro === FOCO).reduce((a, b) => (perda(b) > perda(a) ? b : a)).id;
ligarVizinhos(seletor, porId('familia-anterior'), porId('familia-proxima'), mostrarFamilia);

for (const [criterio, { titulo, texto }] of Object.entries(CRITERIOS)) porId('filas').append(montarFila(criterio, titulo, texto));
montarTabela();
porId('explicacao-creche').textContent = `Nas matrículas passadas, ${numero(ficaram[FOCO])}% das crianças do Morro do Sol ficaram até o fim do ano, `
  + `contra ${numero(ficaram.Centro)}% no Centro, porque o bairro ficou sem ônibus. O algoritmo aprendeu isso como se fosse característica da família. `
  + `Sem o CEP, o peso da distância no cálculo passa de ${numero(peso.com_cep, 2)} para ${numero(peso.sem_cep, 2)} e continua apontando para o mesmo bairro.`;
mostrarFamilia();

function perda({ posicao }) {
  return posicao.com_cep - posicao.pontos;
}

function montarFila(criterio, titulo, texto) {
  const { atendidas, na_fila: naFila } = resumo[criterio].por_bairro[FOCO];
  const emOrdem = [...familias].sort((a, b) => a.posicao[criterio] - b.posicao[criterio]);
  const quadrados = emOrdem.map(({ id, bairro, posicao }) =>
    criar('i', { classe: `${bairro === FOCO ? 'foco' : ''} ${posicao[criterio] <= vagas ? 'dentro' : ''}`, 'data-familia': id }));
  const grade = criar('div', { classe: 'grade', role: 'img', 'aria-label': `${titulo}: ${atendidas} das ${vagas} vagas vão para o Morro do Sol.` }, ...quadrados);
  grade.addEventListener('click', ({ target }) => {
    if (!target.dataset.familia) return;
    seletor.value = target.dataset.familia;
    mostrarFamilia();
  });
  return criar('section', { classe: 'fila' },
    criar('h3', { texto: titulo }), criar('p', { classe: 'fraco', texto }), grade,
    criar('p', { classe: 'resultado-fila' }, criar('strong', { texto: atendidas }), ` de ${naFila} crianças do Morro do Sol conseguem vaga`));
}

function mostrarFamilia() {
  const familia = familias.find((f) => f.id === seletor.value);
  for (const quadrado of porId('filas').querySelectorAll('.grade i')) quadrado.classList.toggle('marcada', quadrado.dataset.familia === familia.id);
  const { bairro, distancia, renda, trabalha, irmao, risco, espera, pontos, posicao } = familia;
  const parcelas = [risco && '40 por risco social', trabalha && '20 porque o responsável trabalha', irmao && '10 por irmão na creche', `${espera} por ${espera === 1 ? 'mês' : 'meses'} de espera`].filter(Boolean);
  porId('ficha-familia').replaceChildren(
    criar('p', { texto: `Mora no bairro ${bairro}, a ${numero(distancia, 1)} km da creche. Renda de ${reais(renda)}, que nenhum critério usa.` }),
    criar('dl', { classe: 'posicoes' }, ...Object.entries(CRITERIOS).map(([criterio, { titulo }]) =>
      criar('div', { classe: posicao[criterio] <= vagas ? 'dentro' : '' }, criar('dt', { texto: titulo }),
        criar('dd', { texto: `${posicao[criterio]}º lugar, ${posicao[criterio] <= vagas ? 'com vaga' : 'sem vaga'}` })))),
    criar('p', { texto: `Conta que a família consegue refazer: ${parcelas.join(' + ')} = ${pontos} pontos.` }),
  );
}

function montarTabela() {
  const linha = (rotulo, valores, classe = '') => criar('tr', { classe }, criar('th', { scope: 'row', texto: rotulo }), ...valores.map((texto) => criar('td', { texto })));
  const resumos = Object.keys(CRITERIOS).map((c) => resumo[c]);
  porId('bairros').replaceChildren(
    criar('thead', {}, criar('tr', {}, criar('th', { scope: 'col', texto: 'Parte atendida' }), ...Object.values(CRITERIOS).map(({ titulo }) => criar('th', { scope: 'col', texto: titulo })))),
    criar('tbody', {},
      ...Object.keys(resumo.com_cep.por_bairro).map((bairro) => linha(bairro, resumos.map((r) => {
        const { atendidas, na_fila: naFila, parte } = r.por_bairro[bairro];
        return `${numero(parte)}% (${atendidas} de ${naFila})`;
      }), bairro === FOCO ? 'foco' : '')),
      linha('Crianças em risco social', resumos.map((r) => `${r.risco_atendido} de ${r.risco_na_fila}`)),
      linha('Renda média de quem entra', resumos.map((r) => reais(r.renda_media_dentro))),
      linha('Renda média de quem fica fora', resumos.map((r) => reais(r.renda_media_fora)))),
  );
}
