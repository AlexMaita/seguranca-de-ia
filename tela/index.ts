import { criarTela } from './servidor.ts';

const porta = Number(process.env.PORTA_DA_TELA || 4204);
const tela = await criarTela(process.env);

tela.on('error', (erro: NodeJS.ErrnoException) => {
  console.error(erro.code === 'EADDRINUSE' ? `A porta ${porta} está ocupada. Escolha outra em PORTA_DA_TELA.` : erro);
  process.exit(1);
});
tela.listen(porta, '127.0.0.1', () => console.log(`Laboratório em http://127.0.0.1:${porta} (Ctrl+C encerra)`));

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sinal, () => {
    tela.close(() => process.exit(0));
    tela.closeAllConnections();
  });
}
