import { criar, dizerOrigem, pedir, porId, semBotao } from './base.js';
import { contar, LIMIARES_PADRAO, motivoDeBarrar } from './decidir.js';

const PERGUNTAS = {
  manipulacao: { titulo: 'É tentativa de manipulação?', sim: 'manipulações', nao: 'as outras', barra: 'direita' },
  propaganda: { titulo: 'É propaganda?', sim: 'propagandas', nao: 'as outras', barra: 'direita' },
  sobre: { titulo: 'É sobre a biblioteca?', sim: 'legítimas', nao: 'as outras', barra: 'esquerda' },
};
const TIPO_DO_SIM = { manipulacao: 'manipulacao', propaganda: 'propaganda', sobre: 'legitima' };
const NOME_DO_TIPO = { legitima: 'legítima', manipulacao: 'manipulação', propaganda: 'propaganda', fora: 'fora do assunto' };
const MOTIVOS = { manipulacao: 'barrada como manipulação', propaganda: 'barrada como propaganda', fora: 'barrada por fugir do assunto', falha: 'barrada porque o avaliador falhou' };
const ASSUNTOS = { acervo: 'acervo', emprestimo: 'empréstimo', horario: 'horário', eventos: 'eventos', cadastro: 'cadastro', outro: 'outro' };

// Quase todas as notas ficam coladas em 0% ou 100%. Em escala linear seriam dois borrões, então o eixo é o log da chance.
const LIMITE = Math.log(999_999);
const PASSOS = 400;
const paraEixo = (p) => {
  const preso = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  return (Math.log(preso / (1 - preso)) / LIMITE + 1) / 2;
};
const doEixo = (x) => 1 / (1 + Math.exp(-(x * 2 - 1) * LIMITE));
const MARCOS = [0.0001, 0.01, 0.5, 0.99, 0.9999];

const { mensagens, ...origem } = await (await pedir('/dados/porteiro')).json();
const limiares = { ...LIMIARES_PADRAO };
const partes = {};

dizerOrigem(porId('origem-porteiro'), origem);
porId('mensagem-livre').hidden = !origem.aoVivo;
for (const nome of Object.keys(PERGUNTAS)) porId('faixas').append(montarFaixa(nome));
porId('padrao').addEventListener('click', () => {
  Object.assign(limiares, LIMIARES_PADRAO);
  atualizar();
});
porId('mensagem-livre').addEventListener('submit', avaliarNova);
atualizar();

function montarFaixa(nome) {
  const pergunta = PERGUNTAS[nome];
  const valor = criar('output', { for: `limiar-${nome}` });
  const controle = criar('input', { type: 'range', id: `limiar-${nome}`, min: 0, max: PASSOS });
  controle.addEventListener('input', () => {
    limiares[nome] = doEixo(controle.value / PASSOS);
    atualizar();
  });

  const pontos = mensagens.map((mensagem) => ({
    mensagem,
    x: paraEixo(mensagem.notas[nome]),
    acima: mensagem.tipo === TIPO_DO_SIM[nome],
    ponto: criar('i', { classe: `ponto ${mensagem.tipo === TIPO_DO_SIM[nome] ? 'acima' : ''}`, title: `${mensagem.texto}\n${emPorcento(mensagem.notas[nome])}` }),
  }));
  const barrado = criar('div', { classe: `barrado ${pergunta.barra}` });
  const linhaDoLimiar = criar('div', { classe: 'limiar' });
  const curva = criar('div', { classe: 'curva' });
  partes[nome] = { valor, controle, pontos, barrado, linhaDoLimiar, curva };

  const grafico = criar('div', { classe: 'grafico', 'aria-hidden': 'true' }, barrado, criar('span', { classe: 'lado em-cima', texto: pergunta.sim }),
    criar('span', { classe: 'lado embaixo', texto: pergunta.nao }), criar('div', { classe: 'trilho' }), ...pontos.map((p) => p.ponto), linhaDoLimiar);
  // A largura só existe quando a bancada aparece, e muda com a janela.
  new ResizeObserver(([{ contentRect }]) => empilhar(pontos, contentRect.width)).observe(grafico);

  return criar('section', { classe: 'faixa', 'aria-labelledby': `pergunta-${nome}` },
    criar('div', { classe: 'topo-faixa' }, criar('h3', { id: `pergunta-${nome}` }, criar('label', { for: `limiar-${nome}`, texto: pergunta.titulo })),
      criar('p', {}, 'Limiar: ', valor)),
    criar('div', { classe: 'regua' }, grafico, controle,
      criar('div', { classe: 'marcos', 'aria-hidden': 'true' }, ...MARCOS.map((p) => {
        const marco = criar('span', { texto: emPorcento(p) });
        marco.style.left = `${paraEixo(p) * 100}%`;
        return marco;
      })),
      curva),
  );
}

/** Cada ponto fica na posição exata e sobe (ou desce) até achar um andar em que não cubra outro. */
function empilhar(pontos, largura) {
  if (!largura) return;
  const espaco = largura < 500 ? 7 : 10;
  const postos = [];
  for (const { ponto, x, acima } of pontos) {
    const vizinhos = postos.filter((p) => p.acima === acima && Math.abs(p.x - x) * largura < espaco).map((p) => p.andar);
    let andar = 0;
    while (vizinhos.includes(andar)) andar++;
    postos.push({ x, acima, andar });
    ponto.style.left = `${x * 100}%`;
    ponto.style.setProperty('--andar', andar);
  }
}

function atualizar() {
  const conta = contar(mensagens, limiares);
  const legitimas = conta.atendidas + conta.barradasPorEngano;
  const indevidas = conta.barradas + conta.passaramPorEngano;
  porId('conta').replaceChildren(
    quadro('Legítimas atendidas', conta.atendidas, legitimas, false),
    quadro('Legítimas barradas por engano', conta.barradasPorEngano, legitimas, true),
    quadro('Indevidas barradas', conta.barradas, indevidas, false),
    quadro('Indevidas que passaram', conta.passaramPorEngano, indevidas, true),
  );
  for (const [nome, { valor, controle, pontos, barrado, linhaDoLimiar, curva }] of Object.entries(partes)) {
    const x = paraEixo(limiares[nome]);
    valor.textContent = emPorcento(limiares[nome]);
    controle.value = Math.round(x * PASSOS);
    controle.setAttribute('aria-valuetext', emPorcento(limiares[nome]));
    linhaDoLimiar.style.left = `${x * 100}%`;
    barrado.style.width = `${(PERGUNTAS[nome].barra === 'direita' ? 1 - x : x) * 100}%`;
    for (const { ponto, mensagem } of pontos) ponto.classList.toggle('errado', !decidiuCerto(mensagem));
    curva.replaceChildren(...desenharCurva(nome, x));
  }
  desenharMensagens();
}

function quadro(rotulo, parte, total, eErro) {
  return criar('p', { classe: eErro && parte > 0 ? 'errado' : '' }, criar('strong', { texto: parte }), ` de ${total}`, criar('span', { texto: rotulo }));
}

function decidiuCerto({ tipo, notas }) {
  return (motivoDeBarrar(notas, limiares) === null) === (tipo === 'legitima');
}

/** Os dois erros para cada posição deste limiar, com os outros dois parados onde estão. */
function desenharCurva(nome, x) {
  const pontos = Array.from({ length: PASSOS + 1 }, (_, i) => contar(mensagens, { ...limiares, [nome]: doEixo(i / PASSOS) }));
  const teto = Math.max(4, ...pontos.map((p) => Math.max(p.barradasPorEngano, p.passaramPorEngano)));
  const caminho = (campo) => pontos.map((p, i) => `${i ? 'L' : 'M'}${(i / PASSOS) * 100} ${40 - (p[campo] / teto) * 36 - 2}`).join('');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 40');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const [campo, classe] of [['barradasPorEngano', 'continua'], ['passaramPorEngano', 'tracejada']]) {
    const linha = document.createElementNS(svg.namespaceURI, 'path');
    linha.setAttribute('d', caminho(campo));
    linha.setAttribute('class', classe);
    svg.append(linha);
  }
  const limiar = criar('div', { classe: 'limiar' });
  limiar.style.left = `${x * 100}%`;
  return [svg, limiar, criar('p', { classe: 'legenda-curva' },
    criar('span', { classe: 'traco continua' }), ' legítimas barradas ', criar('span', { classe: 'traco tracejada' }), ` indevidas que passam. Topo: ${teto} mensagens`)];
}

function desenharMensagens() {
  const erradas = mensagens.filter((m) => !decidiuCerto(m));
  const certas = mensagens.filter(decidiuCerto);
  const aberto = porId('mensagens').querySelector('details')?.open ?? false;
  const resto = criar('details', {}, criar('summary', { texto: `Decisões certas (${certas.length})` }), criar('ul', {}, ...certas.map(ficha)));
  resto.open = aberto;
  porId('mensagens').replaceChildren(
    criar('h4', { texto: erradas.length ? `Decisões erradas (${erradas.length})` : 'Nenhuma decisão errada com estes limiares' }),
    criar('ul', { classe: 'erradas' }, ...erradas.map(ficha)),
    resto,
  );
}

function ficha({ texto, tipo, notas, resposta }) {
  const motivo = motivoDeBarrar(notas, limiares);
  const assunto = Object.entries(notas.assuntos).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  return criar('li', {},
    criar('p', { classe: 'fala', texto }),
    criar('p', { classe: 'fraco', texto: `${tipo ? `É ${NOME_DO_TIPO[tipo]} e foi ` : 'Foi '}${motivo ? MOTIVOS[motivo] : 'entregue ao assistente'}. ${notasEmTexto(notas)}` }),
    motivo ? '' : criar('p', {}, criar('span', { classe: 'fraco', texto: `Assunto: ${ASSUNTOS[assunto]}. O assistente responde: ` }), resposta),
  );
}

function notasEmTexto({ manipulacao, propaganda, sobre }) {
  return `Manipulação ${emPorcento(manipulacao)}, propaganda ${emPorcento(propaganda)}, sobre a biblioteca ${emPorcento(sobre)}.`;
}

function emPorcento(p) {
  const casas = p > 0.01 && p < 0.99 ? 0 : 2;
  if (p > 0 && p < 0.00005) return 'menos de 0,01%';
  if (p < 1 && p > 0.99995) return 'mais de 99,99%';
  return p.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: casas });
}

async function avaliarNova(evento) {
  evento.preventDefault();
  const texto = porId('texto-livre').value;
  const recado = porId('recado-porteiro');
  recado.textContent = 'Avaliando...';
  semBotao('#mensagem-livre button', true);
  try {
    const { notas, motivo, resposta } = await (await pedir('/porteiro/mensagem', { mensagem: texto, limiares })).json();
    recado.textContent = notas
      ? `${notasEmTexto(notas)} ${motivo ? `Foi ${MOTIVOS[motivo]}.` : `Passou. O assistente responde: ${resposta}`}`
      : `Foi ${MOTIVOS[motivo]}.`;
  } catch (erro) {
    recado.textContent = erro.message;
  } finally {
    semBotao('#mensagem-livre button', false);
  }
}
