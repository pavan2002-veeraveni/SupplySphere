import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

const connection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

export const webhookQueue = new Queue('supplysphere-webhooks', { connection });
export const importExportQueue = new Queue('supplysphere-import-export', { connection });

const webhookWorker = new Worker(
  'supplysphere-webhooks',
  async (job) => {
    logger.info({ jobId: job.id, name: job.name, attempt: job.attemptsMade }, 'Processing webhook job');
    return { processedAt: new Date().toISOString() };
  },
  { connection, concurrency: 4 },
);

const importWorker = new Worker(
  'supplysphere-import-export',
  async (job) => {
    logger.info({ jobId: job.id, name: job.name }, 'Processing import/export job');
    return { completedAt: new Date().toISOString() };
  },
  { connection, concurrency: 2 },
);

webhookWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, 'Webhook background job failed');
});

importWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, 'Import/export background job failed');
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Closing BullMQ workers');
  await webhookWorker.close();
  await importWorker.close();
  await webhookQueue.close();
  await importExportQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

logger.info('SupplySphere BullMQ background worker started');
