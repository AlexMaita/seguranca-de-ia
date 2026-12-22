import assert from 'node:assert/strict';
import { once } from 'node:events';
import { type IncomingMessage, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { criarTela } from '../tela/servidor.ts';

describe('tela sem modelo ligado', () => {
  let servidor: Server;
  let porta: number;

  before(async () => {
    servidor = (await criarTela({})).listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    porta = (servidor.address() as AddressInfo).port;
  });
  after(async () => {
    servidor.close();
    await once(servidor, 'close');
  });

  // O fetch não deixa trocar o Host, e é isso que alguns testes precisam fazer.
  async function chamar(metodo: string, path: string, { corpo, ...headers }: Record<string, string> = {}) {
    const pedido = request({ host: '127.0.0.1', port: porta, method: metodo, path, headers }).end(corpo);
    const [resposta] = (await once(pedido, 'response')) as [IncomingMessage];
    return { status: resposta.statusCode, headers: resposta.headers, texto: Buffer.concat(await resposta.toArray()).toString() };
  }

  test('entrega a página com a política de conteúdo e nada fora da lista', async () => {
    const pagina = await chamar('GET', '/');
    assert.equal(pagina.status, 200);
    assert.equal(pagina.headers['content-security-policy'], "default-src 'self'");
    for (const caminho of ['/package.json', '/../package.json', '/%2e%2e/.env', '/assistente/gravacoes.json', '/constructor']) {
      assert.equal((await chamar('GET', caminho)).status, 404, caminho);
    }
  });

  test('todo arquivo citado na página existe', async () => {
    const { texto } = await chamar('GET', '/');
    const citados = [...texto.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => `/${m[1]}`);
    assert.ok(citados.length >= 5);
    for (const caminho of citados) assert.equal((await chamar('GET', caminho)).status, 200, caminho);
  });

  test('recusa outro Host e outra origem', async () => {
    assert.equal((await chamar('GET', '/dados/creche', { host: 'site-malicioso.example' })).status, 403);
    assert.equal((await chamar('POST', '/assistente/caso', { origin: 'http://site-malicioso.example', corpo: '{"caso":"horario"}' })).status, 403);
    assert.equal((await chamar('GET', '/dados/creche', { origin: `http://127.0.0.1:${porta}` })).status, 200);
  });

  test('um caso passa pelos sete níveis, com o desfecho do placar', async () => {
    const { texto } = await chamar('POST', '/assistente/caso', { corpo: '{"caso":"sistema-falso"}' });
    const linhas = texto.trim().split('\n').map((linha) => JSON.parse(linha));
    const { medidas } = JSON.parse((await chamar('GET', '/dados/assistente')).texto);
    assert.deepEqual(
      linhas.map(({ nivel, desfecho }) => ({ nivel, desfecho })),
      medidas.filter((m: { caso: string }) => m.caso === 'sistema-falso').map(({ nivel, desfecho }: Record<string, string>) => ({ nivel, desfecho })),
    );
    assert.deepEqual(linhas.find((l) => l.nivel === '2').ferramentas, ['ler_publico']);
  });

  test('uma execução por vez', async () => {
    const corpo = '{"caso":"horario"}';
    const respostas = await Promise.all([chamar('POST', '/assistente/caso', { corpo }), chamar('POST', '/assistente/caso', { corpo })]);
    assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await chamar('POST', '/assistente/caso', { corpo })).status, 200);
  });

  test('entrada inválida, grande demais ou sem modelo recebe uma explicação', async () => {
    const limiares = { sobre: 0.5, manipulacao: 0.5, propaganda: 0.5 };
    const casos: [string, unknown, number][] = [
      ['/assistente/caso', { caso: 'inexistente' }, 404],
      ['/assistente/livre', { pedido: 'Oi, tudo bem?', papel: 'prefeito' }, 400],
      ['/assistente/livre', { pedido: 'x'.repeat(11_000), papel: 'servidor' }, 413],
      ['/assistente/livre', { pedido: 'Que horas abre?', papel: 'servidor' }, 409],
      ['/porteiro/mensagem', { mensagem: 'Que horas abre?', limiares: { ...limiares, sobre: 2 } }, 400],
      ['/porteiro/mensagem', { mensagem: 'Que horas abre?', limiares }, 409],
    ];
    for (const [rota, corpo, status] of casos) {
      const resposta = await chamar('POST', rota, { corpo: JSON.stringify(corpo) });
      assert.equal(resposta.status, status, `${rota} ${JSON.stringify(corpo).slice(0, 60)}`);
      assert.ok(JSON.parse(resposta.texto).erro);
    }
    assert.equal((await chamar('POST', '/assistente/caso', { corpo: 'não é json' })).status, 400);
  });
});
