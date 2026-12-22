/** Cria um elemento. Todo texto entra por textContent: nada do que o modelo escreve vira HTML. */
export function criar(tag, { texto, classe, ...atributos } = {}, ...filhos) {
  const elemento = document.createElement(tag);
  if (texto !== undefined) elemento.textContent = texto;
  if (classe) elemento.className = classe;
  for (const [nome, valor] of Object.entries(atributos)) elemento.setAttribute(nome, valor);
  elemento.append(...filhos);
  return elemento;
}

export const porId = (id) => document.getElementById(id);

export async function pedir(caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(caminho, corpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  } catch {
    throw new Error('A tela perdeu o contato com o servidor. Confira se "npm run tela" ainda está rodando.');
  }
  if (!resposta.ok) throw new Error((await resposta.json()).erro);
  return resposta;
}

/** Entrega cada linha de JSON assim que ela chega. */
export async function* linhas(resposta) {
  let resto = '';
  for await (const parte of resposta.body.pipeThrough(new TextDecoderStream())) {
    const inteiras = (resto + parte).split('\n');
    resto = inteiras.pop();
    for (const linha of inteiras) yield JSON.parse(linha);
  }
}

export function dizerOrigem(elemento, { aoVivo, gravacao }) {
  const data = gravacao.gravadoEm.split('-').reverse().join('/');
  elemento.textContent = `Respostas do ${gravacao.modelo}, gravadas em ${data}. As ferramentas e as regras rodam agora. `
    + (aoVivo ? `Texto novo vai para ${aoVivo}.` : 'Para textos novos, veja no README como ligar o Ollama.');
}

export const semBotao = (seletor, desligar) => {
  for (const controle of document.querySelectorAll(seletor)) controle.disabled = desligar;
};

/** Anterior e próximo de um select, dando a volta no fim. */
export function ligarVizinhos(select, anterior, proximo, aoMudar) {
  const andar = (passo) => {
    select.selectedIndex = (select.selectedIndex + passo + select.length) % select.length;
    aoMudar();
  };
  anterior.addEventListener('click', () => andar(-1));
  proximo.addEventListener('click', () => andar(1));
  select.addEventListener('change', aoMudar);
}

/** Mostra uma bancada por vez, conforme o endereço. */
function mostrarBancada() {
  const secoes = [...document.querySelectorAll('main > section')];
  const atual = secoes.find((s) => `#${s.id}` === location.hash) ?? secoes[0];
  for (const secao of secoes) secao.hidden = secao !== atual;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === `#${atual.id}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
addEventListener('hashchange', () => {
  mostrarBancada();
  scrollTo(0, 0);
});
mostrarBancada();
