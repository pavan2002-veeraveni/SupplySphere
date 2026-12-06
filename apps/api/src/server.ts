import { createApp } from './create-app.js';
import { env } from './config/env.js';
import { prisma } from './database/prisma.js';
import { dbStore } from './database/store.js';
import { logger } from './utils/logger.js';

const app = createApp();

async function bootstrap() {
  if (env.DATA_STORE_MODE === 'prisma') {
    try {
      await dbStore.initFromPostgres();
      logger.info('Hydrated SupplySphere operational cache from PostgreSQL');
    } catch (err) {
      logger.error({ err }, 'Failed to connect/hydrate from PostgreSQL on startup');
      process.exit(1);
    }
  }

  const server = app.listen(env.API_PORT, () => {
    logger.info(
      { port: env.API_PORT, env: env.NODE_ENV, storeMode: env.DATA_STORE_MODE },
      'SupplySphere Core API listening',
    );
  });

  async function shutdown(signal: string) {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      try {
        await prisma.$disconnect();
      } catch {
        // Ignore if DB not connected
      }
      logger.info('HTTP server closed cleanly');
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (!process.env.VERCEL) {
  bootstrap();
}

export default app;
