import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { hydrateFromPostgres, runPrismaTransaction } from './prisma-store.js';
import { createInitialSeedDataset, type SeedDataset } from './seed-data.js';

/**
 * Keyed Async Mutex implementing deterministic lock ordering and ACID-style
 * snapshot rollback for hermetic transactional operations & concurrency testing.
 */
class KeyedLockManager {
  private queues = new Map<string, Promise<void>>();

  async withLocks<T>(keys: string[], fn: () => Promise<T>): Promise<T> {
    const sortedUnique = Array.from(new Set(keys)).sort();
    const releases: Array<() => void> = [];

    for (const key of sortedUnique) {
      const prev = this.queues.get(key) ?? Promise.resolve();
      let releaseFn!: () => void;
      const next = new Promise<void>((resolve) => {
        releaseFn = resolve;
      });
      this.queues.set(key, prev.then(() => next));
      await prev;
      releases.push(releaseFn);
    }

    try {
      return await fn();
    } finally {
      for (const release of releases.reverse()) {
        release();
      }
    }
  }
}

export class SupplySphereStore {
  public data: SeedDataset;
  public mode: 'prisma' | 'memory';
  private lockManager = new KeyedLockManager();
  private txChain: Promise<void> = Promise.resolve();
  private hydrated = false;
  private hydrationPromise: Promise<void> | null = null;

  constructor(initial?: SeedDataset, mode: 'prisma' | 'memory' = env.DATA_STORE_MODE) {
    this.mode = mode;
    this.data = initial ?? createInitialSeedDataset();
  }

  async initFromPostgres(): Promise<void> {
    if (this.mode !== 'prisma') return;
    this.data = await hydrateFromPostgres(prisma);
    this.hydrated = true;
  }

  async ensureHydrated(): Promise<void> {
    if (this.mode !== 'prisma' || this.hydrated) return;
    if (!this.hydrationPromise) {
      this.hydrationPromise = this.initFromPostgres().finally(() => {
        this.hydrationPromise = null;
      });
    }
    await this.hydrationPromise;
  }

  async syncForRead(): Promise<void> {
    if (this.mode !== 'prisma') return;
    this.data = await hydrateFromPostgres(prisma);
    this.hydrated = true;
  }

  reset(initial?: SeedDataset): void {
    this.data = initial ?? createInitialSeedDataset();
  }

  /**
   * Executes `fn` inside an ACID transaction.
   * - In `prisma` mode: uses PostgreSQL `$transaction` with `SELECT ... FOR UPDATE` row locks.
   * - In `memory` mode: uses deterministic keyed locking + snapshot rollback.
   */
  async withTransaction<T>(lockKeys: string[], fn: (db: SeedDataset) => Promise<T> | T): Promise<T> {
    if (this.mode === 'prisma') {
      let txResult!: T;
      const runPg = async () => {
        await this.lockManager.withLocks(lockKeys, async () => {
          const { result, dataset } = await runPrismaTransaction(prisma, lockKeys, fn);
          this.data = dataset;
          txResult = result;
        });
      };
      const nextChain = this.txChain.then(runPg, runPg);
      this.txChain = nextChain.then(
        () => undefined,
        () => undefined,
      );
      await nextChain;
      return txResult;
    }

    let result!: T;
    const run = async () => {
      await this.lockManager.withLocks(lockKeys, async () => {
        const snapshot = structuredClone(this.data);
        try {
          result = await fn(this.data);
        } catch (err) {
          this.data = snapshot;
          throw err;
        }
      });
    };

    const nextChain = this.txChain.then(run, run);
    this.txChain = nextChain.then(
      () => undefined,
      () => undefined,
    );
    await nextChain;
    return result;
  }
}

export const dbStore = new SupplySphereStore();
