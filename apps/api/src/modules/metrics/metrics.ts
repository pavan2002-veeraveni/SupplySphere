import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { dbStore } from '../../database/store.js';

const counters = {
  httpRequestsTotal: 0,
  httpErrorsTotal: 0,
};

export function metricsMiddleware(_req: Request, res: Response, next: NextFunction): void {
  counters.httpRequestsTotal += 1;
  res.on('finish', () => {
    if (res.statusCode >= 500) counters.httpErrorsTotal += 1;
  });
  next();
}

export function renderPrometheusMetrics(): string {
  const db = dbStore.data;
  const lines = [
    '# HELP supplysphere_http_requests_total Total HTTP requests handled by SupplySphere Core API',
    '# TYPE supplysphere_http_requests_total counter',
    `supplysphere_http_requests_total ${counters.httpRequestsTotal}`,
    '# HELP supplysphere_http_errors_total Total 5xx HTTP responses',
    '# TYPE supplysphere_http_errors_total counter',
    `supplysphere_http_errors_total ${counters.httpErrorsTotal}`,
    '# HELP supplysphere_inventory_ledger_entries Total immutable inventory ledger records',
    '# TYPE supplysphere_inventory_ledger_entries gauge',
    `supplysphere_inventory_ledger_entries ${db.ledger.length}`,
    '# HELP supplysphere_open_work_orders Open manufacturing work orders',
    '# TYPE supplysphere_open_work_orders gauge',
    `supplysphere_open_work_orders ${db.workOrders.filter((w) => !['COMPLETED', 'CANCELLED', 'FAILED'].includes(w.status)).length}`,
    '# HELP supplysphere_active_quality_holds Active quality holds',
    '# TYPE supplysphere_active_quality_holds gauge',
    `supplysphere_active_quality_holds ${db.qualityHolds.filter((h) => h.status === 'ACTIVE').length}`,
    '# HELP supplysphere_store_mode Active persistence mode (1 = prisma, 0 = memory)',
    '# TYPE supplysphere_store_mode gauge',
    `supplysphere_store_mode ${env.DATA_STORE_MODE === 'prisma' ? 1 : 0}`,
  ];
  return lines.join('\n') + '\n';
}
