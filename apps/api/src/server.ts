import { buildApp } from './app.js';
import { env } from './env.js';

async function main() {
  const { app } = await buildApp(env);

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} recebido, encerrando...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: env.API_HOST, port: env.API_PORT });
}

main().catch((err: unknown) => {
  console.error('✖ Falha ao iniciar a API:', err);
  process.exit(1);
});
