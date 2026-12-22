import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gravar, repetir } from '../comum/gravador.ts';
import { lerServico } from '../comum/modelo.ts';

test('grava uma vez, repete sem rede e explica o pedido sem gravação', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'gravador-'));
  const caminho = join(pasta, 'gravacoes.json');
  try {
    let chamadas = 0;
    const servico = async () => Response.json({ vez: ++chamadas });
    const pedido = { method: 'POST', body: '{"pergunta": 1}' };
    const gravando = gravar(caminho, 'falso', servico);
    await gravando('http://modelo.invalid', pedido);
    await gravando('http://modelo.invalid', pedido);
    assert.equal(chamadas, 1);

    const repetindo = repetir(caminho);
    assert.deepEqual(await (await repetindo('http://modelo.invalid', pedido)).json(), { vez: 1 });
    await assert.rejects(repetindo('http://modelo.invalid', { body: '{"pergunta": 2}' }), /ligue o Ollama/);
    assert.throws(() => gravar(caminho, 'outro-modelo'), /foi gravado com falso/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('erro do serviço não vira gravação', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'gravador-'));
  try {
    const respostas = [new Response('ocupado', { status: 503 }), Response.json({ ok: true })];
    const gravando = gravar(join(pasta, 'g.json'), 'falso', async () => respostas.shift()!);
    assert.equal((await gravando('x', { body: 'a' })).status, 503);
    assert.deepEqual(await (await gravando('x', { body: 'a' })).json(), { ok: true });
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('sem ambiente usa a demonstração, e configuração pela metade é recusada', () => {
  assert.equal(lerServico({ LLM_BASE_URL: '', LLM_MODEL: '' }), null);
  assert.throws(() => lerServico({ LLM_BASE_URL: 'http://127.0.0.1:11434/v1' }), /LLM_MODEL/);
});
