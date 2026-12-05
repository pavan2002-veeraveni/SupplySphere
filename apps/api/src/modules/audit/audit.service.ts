import { v4 as uuidv4 } from 'uuid';
import type { SeedDataset } from '../../database/seed-data.js';
import type { AuditLogRecord } from '../../database/types.js';
import { dbStore } from '../../database/store.js';
import { Router } from 'express';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { sendSuccess } from '../../utils/response.js';

export function recordAudit(
  db: SeedDataset,
  entry: Omit<AuditLogRecord, 'id' | 'createdAt'>,
): AuditLogRecord {
  const record: AuditLogRecord = {
    id: uuidv4(),
    ...entry,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(record);
  return record;
}

export function createNotification(
  db: SeedDataset,
  organizationId: string,
  title: string,
  message: string,
  severity: 'INFO' | 'WARNING' | 'CRITICAL' = 'INFO',
) {
  db.notifications.unshift({
    id: uuidv4(),
    organizationId,
    title,
    message,
    severity,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

export const auditRouter = Router();

auditRouter.use(authenticationMiddleware);

auditRouter.get('/', requirePermissions('audit:read'), (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
  const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
  const action = typeof req.query.action === 'string' ? req.query.action : undefined;

  let logs = dbStore.data.auditLogs.filter((l) => l.organizationId === req.user!.organizationId);
  if (entityType) logs = logs.filter((l) => l.entityType === entityType);
  if (action) logs = logs.filter((l) => l.action.toLowerCase().includes(action.toLowerCase()));

  const total = logs.length;
  const items = logs.slice((page - 1) * limit, page * limit);
  sendSuccess(req, res, items, 'Audit logs retrieved', 200, {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});
