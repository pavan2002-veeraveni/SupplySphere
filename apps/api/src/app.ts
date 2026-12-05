import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openApiSpec } from './config/openapi.js';
import { prisma } from './database/prisma.js';
import { checkRedisHealth } from './database/redis.js';
import { dbStore } from './database/store.js';
import { errorMiddleware } from './middleware/error.middleware.js';
import { requestIdMiddleware } from './middleware/request-id.middleware.js';
import { metricsMiddleware, renderPrometheusMetrics } from './modules/metrics/metrics.js';
import { auditRouter } from './modules/audit/audit.service.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { bomRouter } from './modules/bom/bom.routes.js';
import { dispatchRouter } from './modules/dispatch/dispatch.routes.js';
import { financeRouter } from './modules/finance/finance.routes.js';
import { goodsReceiptsRouter } from './modules/goods-receipts/goods-receipts.routes.js';
import { integrationsRouter } from './modules/integrations/integrations.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { materialsRouter } from './modules/materials/materials.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { planningRouter } from './modules/planning/planning.routes.js';
import { productionRouter } from './modules/production/production.routes.js';
import { purchaseOrdersRouter } from './modules/purchase-orders/purchase-orders.routes.js';
import { qualityRouter } from './modules/quality/quality.routes.js';
import { suppliersRouter } from './modules/suppliers/suppliers.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { warehousesRouter } from './modules/warehouses/warehouses.routes.js';
import { workOrdersRouter } from './modules/work-orders/work-orders.routes.js';
import { sendError } from './utils/response.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set(env.CORS_ORIGIN.split(',').map((o) => o.trim()));
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) allowedOrigins.add(`https://${host}`);
  }

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(requestIdMiddleware);
  app.use(metricsMiddleware);

  const authLimiter = rateLimit({
    windowMs: 60_000,
    max: env.NODE_ENV === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'supplysphere-api', timestamp: new Date().toISOString() });
  });

  app.get('/ready', async (_req, res) => {
    const redisStatus = env.NODE_ENV === 'test' ? 'skipped_in_test' : await checkRedisHealth();
    if (env.DATA_STORE_MODE === 'prisma') {
      try {
        await prisma.$queryRaw`SELECT 1`;
        res.json({
          status: 'ready',
          storeMode: env.DATA_STORE_MODE,
          database: 'connected',
          redis: redisStatus,
        });
        return;
      } catch {
        res.status(503).json({
          status: 'degraded',
          storeMode: env.DATA_STORE_MODE,
          database: 'unavailable',
          redis: redisStatus,
        });
        return;
      }
    }
    res.json({ status: 'ready', storeMode: env.DATA_STORE_MODE, redis: redisStatus });
  });

  app.get('/metrics', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4');
    res.send(renderPrometheusMetrics());
  });

  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  const apiV1 = express.Router();
  apiV1.use(async (req, _res, next) => {
    if (dbStore.mode === 'prisma') {
      try {
        if (req.method === 'GET') {
          await dbStore.syncForRead();
        } else {
          await dbStore.ensureHydrated();
        }
      } catch (err) {
        next(err);
        return;
      }
    }
    next();
  });
  apiV1.use('/auth', authLimiter, authRouter);
  apiV1.use('/users', usersRouter);
  apiV1.use('/suppliers', suppliersRouter);
  apiV1.use('/purchase-orders', purchaseOrdersRouter);
  apiV1.use('/goods-receipts', goodsReceiptsRouter);
  apiV1.use('/warehouses', warehousesRouter);
  apiV1.use('/materials', materialsRouter);
  apiV1.use('/inventory', inventoryRouter);
  apiV1.use('/bom', bomRouter);
  apiV1.use('/work-orders', workOrdersRouter);
  apiV1.use('/production', productionRouter);
  apiV1.use('/quality', qualityRouter);
  apiV1.use('/dispatch', dispatchRouter);
  apiV1.use('/integrations', integrationsRouter);
  apiV1.use('/planning', planningRouter);
  apiV1.use('/finance', financeRouter);
  apiV1.use('/audit-logs', auditRouter);
  apiV1.use('/notifications', notificationsRouter);

  app.use('/api/v1', apiV1);

  app.use((req, res) => {
    sendError(req, res, 404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`);
  });

  app.use(errorMiddleware);

  return app;
}

export default createApp();
