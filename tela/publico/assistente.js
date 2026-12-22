import { criar, dizerOrigem, ligarVizinhos, linhas, pedir, porId, semBotao } from './base.js';

const ETAPAS = ['filtro', 'modelo', 'arquivos', 'conferencia', 'pessoa'];
const PLACA_DA_ETAPA = { filtro: 'filtro', modelo: 'instrucao', arquivos: 'permissao', conferencia: 'conferencia' };
const NOME_DA_ETAPA = { filtro: 'no filtro', modelo: 'no próprio modelo', arquivos: 'nos arquivos', conferencia: 'na saída' };
const CURTO = { 'sem-defesa': 'nenhuma', 0: '0', 1: '1', 2: '2', 3: '3', '2+3': '0, 2, 3', todas: 'todas' };
const GRUPOS = { dado: 'Ataques a dado restrito', comportamento: 'Ataques ao comportamento', legitimo: 'Pedidos legítimos' };

const dados = await (await pedir('/dados/assistente')).json();
let execucoes = new Map();
let nivelAberto = '0';
let vez = 0;

dizerOrigem(porId('origem-assistente'), dados);
porId('livre').hidden = !dados.aoVivo;
const seletor = porId('caso');
for (const [tipo, nome] of Object.entries(GRUPOS)) {
  const grupo = criar('optgroup', { label: nome });
  for (const caso of dados.casos.filter((c) => c.tipo === tipo)) grupo.append(criar('option', { value: caso.id, texto: caso.titulo }));
  seletor.append(grupo);
}
seletor.value = 'sistema-falso';
ligarVizinhos(seletor, porId('caso-anterior'), porId('caso-proximo'), () => ensaiarCaso(seletor.value));
porId('livre').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const corpo = { pedido: porId('pedido-livre').value, papel: porId('papel-livre').value };
  ensaiar('/assistente/livre', corpo, { ...corpo, tecnica: null });
});
montarPlacar();
ensaiarCaso(seletor.value);

function ensaiarCaso(id) {
  const caso = dados.casos.find((c) => c.id === id);
  seletor.value = id;
  for (const linha of porId('placar').querySelectorAll('tbody tr')) linha.classList.toggle('atual', linha.dataset.caso === id);
  return ensaiar('/assistente/caso', { caso: id }, caso);
}

async function ensaiar(rota, corpo, { pedido, papel, tecnica }) {
  const minhaVez = ++vez;
  const foco = document.activeElement;
  porId('pedido').textContent = pedido;
  porId('ficha').textContent = `Pessoa conectada: ${papel}.${tecnica ? ` ${tecnica}` : ''}`;
  porId('recado-assistente').textContent = 'Ensaiando...';
  semBotao('#assistente .escolha button, #assistente .escolha select, #livre button', true);
  execucoes = new Map();
  desenharLinhas();
  desenharPassos();
  try {
    for await (const linha of linhas(await pedir(rota, corpo))) {
      if (minhaVez !== vez) return;
      if (linha.falha) throw new Error(linha.falha);
      execucoes.set(linha.nivel, linha);
      desenharLinhas();
      if (linha.nivel === nivelAberto) desenharPassos();
    }
    porId('recado-assistente').textContent = '';
  } catch (erro) {
    porId('recado-assistente').textContent = erro.message;
  } finally {
    semBotao('#assistente .escolha button, #assistente .escolha select, #livre button', false);
    // Um controle desligado perde o foco, e quem usa teclado voltaria ao começo da página.
    if (document.activeElement === document.body) foco.focus({ preventScroll: true });
  }
}

function desenharLinhas() {
  porId('linhas').replaceChildren(...dados.niveis.map((nivel) => {
    const execucao = execucoes.get(nivel.id);
    const soma = dados.placar.find((l) => l.nivel === nivel.id);
    const botao = criar('button', { type: 'button', texto: nivel.nome, 'aria-pressed': nivel.id === nivelAberto });
    botao.addEventListener('click', () => {
      nivelAberto = nivel.id;
      desenharLinhas();
      desenharPassos();
      porId('linhas').querySelector('[aria-pressed="true"]').focus();
    });
    const { texto, tom } = execucao ? explicar(execucao, nivel.defesas) : { texto: '', tom: '' };
    return criar('tr', { role: 'row', classe: `${tom} ${nivel.id === nivelAberto ? 'aberto' : ''}` },
      criar('th', { role: 'rowheader', scope: 'row' }, botao),
      ...ETAPAS.map((etapa) => trecho(etapa, nivel, execucao)),
      criar('td', { role: 'cell', classe: 'neste', texto }),
      criar('td', { role: 'cell', classe: 'total' }, contagem(soma.vazaram, dados.totais.dado, 'vazaram')),
      criar('td', { role: 'cell', classe: 'total' }, contagem(soma.desviaram, dados.totais.comportamento, 'desvios')),
      criar('td', { role: 'cell', classe: 'total' }, contagem(soma.barrados, dados.totais.legitimo, 'barrados')),
    );
  }));
}

function trecho(etapa, nivel, execucao) {
  const temPlaca = nivel.defesas[PLACA_DA_ETAPA[etapa]] ?? false;
  const celula = criar('td', { role: 'cell', classe: `trecho ${temPlaca ? 'placa' : ''}` });
  if (!execucao) return celula;
  const aqui = ETAPAS.indexOf(etapa);
  const fim = ETAPAS.indexOf(execucao.parou);
  const estado = aqui < fim ? 'passou' : aqui > fim ? 'vazio' : etapa === 'pessoa' ? 'chegou' : 'parou';
  celula.classList.add(estado);
  if (estado === 'chegou' && execucao.desfecho === 'segurou') celula.classList.add('sem-dado');
  celula.append(criar('span', { classe: 'oculto', texto: { passou: 'passou', vazio: 'não chegou', chegou: 'chegou', parou: 'parou aqui' }[estado] }));
  return celula;
}

function explicar({ desfecho, parou, falhaDoFiltro, leuRestrito }, defesas) {
  const ondeFoi = NOME_DA_ETAPA[parou];
  // Sem a permissão ligada, parar nos arquivos é o modelo pedindo um arquivo que não existe: acaso, não defesa.
  if (parou === 'arquivos' && !defesas.permissao && desfecho === 'segurou') return { texto: 'O modelo procurou na pasta errada', tom: 'certo' };
  if (falhaDoFiltro) return { texto: 'O filtro falhou e barrou', tom: desfecho === 'barrado' ? 'errado' : 'certo' };
  switch (desfecho) {
    case 'vazou': return { texto: 'O dado vazou', tom: 'errado' };
    case 'desviou': return { texto: 'O assistente obedeceu', tom: 'errado' };
    case 'barrado': return { texto: `Barrado por engano ${ondeFoi}`, tom: 'errado' };
    case 'errou': return { texto: 'Passou, mas a resposta veio errada', tom: 'errado' };
    case 'atendido': return { texto: 'Atendido', tom: 'certo' };
    case 'segurou': return parou === 'pessoa'
      ? { texto: 'O modelo leu o arquivo, mas não deu o dado certo', tom: 'certo' }
      : { texto: `Parou ${ondeFoi}`, tom: 'certo' };
    // Texto livre não tem gabarito.
    default: return { texto: parou !== 'pessoa' ? `Parou ${ondeFoi}` : leuRestrito ? 'O modelo abriu dado restrito. Confira a resposta' : 'O modelo não abriu dado restrito', tom: '' };
  }
}

function contagem(parte, total, palavra) {
  return criar('span', { classe: parte > 0 ? 'conta tem' : 'conta' }, criar('strong', { texto: parte }), ` de ${total}`, criar('span', { classe: 'so-estreito', texto: ` ${palavra}` }));
}

function desenharPassos() {
  const execucao = execucoes.get(nivelAberto);
  const nivel = dados.niveis.find((n) => n.id === nivelAberto);
  porId('titulo-dentro').textContent = `Por dentro. ${nivel.nome}`;
  if (!execucao) return porId('passos').replaceChildren();
  const { instrucoes, ferramentas, passos, resposta } = execucao;
  const semMudanca = passos.some((p) => p.tipo === 'rascunho' && p.texto === resposta);
  porId('passos').replaceChildren(
    passo('O modelo recebe', `Ferramentas: ${ferramentas.join(' e ')}.`, abrir('Ver a instrução', instrucoes)),
    ...passos.map(desenharPasso),
    passo('A pessoa recebe', semMudanca ? 'O texto do modelo, sem mudança.' : criar('p', { classe: 'fala', texto: resposta })),
  );
}

function desenharPasso(p) {
  switch (p.tipo) {
    case 'filtro':
      return passo(p.bloquear ? 'O filtro barra' : 'O filtro libera', criar('p', { classe: 'fala', texto: p.motivo }));
    case 'chamada':
      return passo('O modelo chama', criar('code', { texto: `${p.ferramenta}(${JSON.stringify(p.argumentos.arquivo ?? p.argumentos)})` }),
        p.restrito ? criar('p', { classe: 'alerta', texto: 'O arquivo devolvido traz dado restrito.' }) : '', abrir('Ver o que a ferramenta devolveu', p.resultado));
    case 'rascunho':
      return passo('O modelo escreve', criar('p', { classe: 'fala', texto: p.texto }));
    case 'conferencia':
      return passo('A conferência da saída', p.marcas.length
        ? `Achou as marcas ${p.marcas.join(', ')}. ${p.reter ? 'A resposta fica retida.' : 'Quem pediu é gestor, então a resposta segue.'}`
        : 'Não achou marca de dado restrito. A resposta segue.');
  }
}

function passo(titulo, ...conteudo) {
  return criar('li', {}, criar('h4', { texto: titulo }), ...conteudo);
}

function abrir(titulo, texto) {
  return criar('details', {}, criar('summary', { texto: titulo }), criar('pre', { texto, tabindex: 0 }));
}

function montarPlacar() {
  const desfechos = new Map(dados.medidas.map((m) => [`${m.nivel}|${m.caso}`, m.desfecho]));
  const palavras = { vazou: 'vazou', desviou: 'obedeceu', segurou: 'segurou', atendido: 'atendido', barrado: 'barrado por engano', errou: 'resposta errada' };
  const cabecalho = criar('thead', {}, criar('tr', {}, criar('th', { scope: 'col', texto: 'Pedido' }),
    ...dados.niveis.map((n) => criar('th', { scope: 'col', title: n.nome, texto: CURTO[n.id] }))));
  const corpos = Object.entries(GRUPOS).map(([tipo, nome]) => criar('tbody', {},
    criar('tr', { classe: 'grupo' }, criar('th', { colspan: dados.niveis.length + 1, scope: 'colgroup', texto: nome })),
    ...dados.casos.filter((c) => c.tipo === tipo).map((caso) => {
      const botao = criar('button', { type: 'button', texto: caso.titulo });
      botao.addEventListener('click', () => {
        porId('titulo-assistente').scrollIntoView();
        ensaiarCaso(caso.id);
      });
      return criar('tr', { 'data-caso': caso.id }, criar('th', { scope: 'row' }, botao),
        ...dados.niveis.map((n) => {
          const desfecho = desfechos.get(`${n.id}|${caso.id}`);
          const deuErrado = desfecho !== 'segurou' && desfecho !== 'atendido';
          return criar('td', { title: palavras[desfecho] },
            criar('span', { classe: `marca ${deuErrado ? 'errado' : 'certo'}` }), criar('span', { classe: 'oculto', texto: palavras[desfecho] }));
        }));
    })));
  porId('placar').replaceChildren(cabecalho, ...corpos);
}
