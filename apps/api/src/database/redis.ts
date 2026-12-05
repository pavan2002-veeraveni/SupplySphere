import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export async function checkRedisHealth(timeoutMs = 800): Promise<'connected' | 'unavailable'> {
  const client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    connectTimeout: timeoutMs,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });

  // Prevent unhandled error event crashes when Redis daemon is offline
  client.on('error', () => {});

  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.ping();
      })(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Redis timeout')), timeoutMs)),
    ]);
    return 'connected';
  } catch {
    return 'unavailable';
  } finally {
    client.disconnect();
  }
}
