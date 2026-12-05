import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { createNotification, recordAudit } from '../audit/audit.service.js';

export const qualityRouter = Router();
qualityRouter.use(authenticationMiddleware);

const createInspectionSchema = z.object({
  inspectionType: z.enum(['INCOMING', 'IN_PROCESS', 'FINAL']),
  goodsReceiptId: z.string().optional(),
  productionBatchId: z.string().optional(),
  lotId: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        parameterName: z.string().min(1),
        expectedSpec: z.string().min(1),
        measuredValue: z.string().min(1),
        passed: z.boolean(),
      }),
    )
    .min(1),
  defects: z
    .array(
      z.object({
        defectCode: z.string().min(1),
        severity: z.enum(['MINOR', 'MAJOR', 'CRITICAL']),
        quantity: z.number().positive(),
        description: z.string().min(1),
      }),
    )
    .default([]),
});

const placeHoldSchema = z.object({
  productionBatchId: z.string().optional(),
  lotId: z.string().optional(),
  reason: z.string().min(3),
});

const releaseHoldSchema = z.object({
  decision: z.string().min(2).default('APPROVED_FOR_RELEASE'),
  notes: z.string().optional(),
});

qualityRouter.get('/plans', requirePermissions('quality:read'), (req, res) => {
  const plans = dbStore.data.qualityPlans.filter((p) => p.organizationId === req.user!.organizationId);
  sendSuccess(req, res, plans, 'Quality plans retrieved');
});

qualityRouter.post(
  '/plans',
  requirePermissions('quality:write'),
  validateRequest({
    body: z.object({
      name: z.string().min(2),
      inspectionType: z.enum(['INCOMING', 'IN_PROCESS', 'FINAL']),
      productId: z.string().optional(),
      materialId: z.string().optional(),
      criteria: z.record(z.unknown()),
    }),
  }),
  async (req, res, next) => {
    try {
      const plan = await dbStore.withTransaction([`qp:${req.user!.organizationId}`], (db) => {
        const created = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          name: req.body.name,
          inspectionType: req.body.inspectionType,
          productId: req.body.productId ?? null,
          materialId: req.body.materialId ?? null,
          criteria: req.body.criteria,
          isActive: true,
        };
        db.qualityPlans.push(created);
        return created;
      });
      sendSuccess(req, res, plan, 'Quality plan created', 201);
    } catch (err) {
      next(err);
    }
  },
);

qualityRouter.get('/inspections', requirePermissions('quality:read'), (req, res) => {
  const list = dbStore.data.inspections.filter((i) => i.organizationId === req.user!.organizationId);
  sendSuccess(req, res, list, 'Quality inspections retrieved');
});

qualityRouter.get('/holds', requirePermissions('quality:read'), (req, res) => {
  const list = dbStore.data.qualityHolds.filter((h) => h.organizationId === req.user!.organizationId);
  sendSuccess(req, res, list, 'Quality holds retrieved');
});

qualityRouter.post(
  '/inspections',
  requirePermissions('quality:write'),
  validateRequest({ body: createInspectionSchema }),
  async (req, res, next) => {
    try {
      const result = await dbStore.withTransaction([`qc:${req.user!.organizationId}`], (db) => {
        const allPassed = req.body.items.every((i: { passed: boolean }) => i.passed) && req.body.defects.length === 0;
        const status = allPassed ? ('PASSED' as const) : ('FAILED' as const);
        const now = new Date().toISOString();

        const inspection = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          inspectionNumber: `QI-${new Date().getFullYear()}-${String(db.inspections.length + 1001)}`,
          inspectionType: req.body.inspectionType,
          goodsReceiptId: req.body.goodsReceiptId ?? null,
          productionBatchId: req.body.productionBatchId ?? null,
          lotId: req.body.lotId ?? null,
          status,
          inspectorId: req.user!.userId,
          inspectedAt: now,
          notes: req.body.notes ?? null,
          items: (req.body.items as Array<{
            parameterName: string;
            expectedSpec: string;
            measuredValue: string;
            passed: boolean;
          }>).map((i) => ({ id: uuidv4(), ...i })),
          defects: (req.body.defects as Array<{
            defectCode: string;
            severity: 'MINOR' | 'MAJOR' | 'CRITICAL';
            quantity: number;
            description: string;
          }>).map((d) => ({ id: uuidv4(), ...d })),
          createdAt: now,
          updatedAt: now,
        };
        db.inspections.unshift(inspection);

        let hold = null;
        if (status === 'FAILED') {
          if (inspection.productionBatchId) {
            const batch = db.batches.find((b) => b.id === inspection.productionBatchId);
            if (batch) batch.status = 'QUARANTINED';
          }
          if (inspection.lotId) {
            const lot = db.lots.find((l) => l.id === inspection.lotId);
            if (lot) lot.status = 'QUARANTINED';
          }

          hold = {
            id: uuidv4(),
            organizationId: req.user!.organizationId,
            inspectionId: inspection.id,
            productionBatchId: inspection.productionBatchId ?? null,
            lotId: inspection.lotId ?? null,
            reason: `Automatic hold: failed inspection ${inspection.inspectionNumber}`,
            status: 'ACTIVE' as const,
            placedById: req.user!.userId,
            placedAt: now,
            releases: [],
          };
          db.qualityHolds.unshift(hold);

          createNotification(
            db,
            req.user!.organizationId,
            `Quality Hold Triggered: ${inspection.inspectionNumber}`,
            `Batch/Lot quarantined automatically due to failed ${inspection.inspectionType} inspection.`,
            'CRITICAL',
          );
        } else if (inspection.productionBatchId) {
          const batch = db.batches.find((b) => b.id === inspection.productionBatchId);
          if (batch && batch.status === 'COMPLETED') {
            batch.status = 'RELEASED';
          }
        }

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: status === 'PASSED' ? 'QUALITY_INSPECTION_PASSED' : 'QUALITY_INSPECTION_FAILED',
          entityType: 'QualityInspection',
          entityId: inspection.id,
          requestId: req.requestId,
          afterData: { status, holdPlaced: Boolean(hold) },
        });

        return { inspection, hold };
      });
      sendSuccess(req, res, result, 'Quality inspection recorded', 201);
    } catch (err) {
      next(err);
    }
  },
);

qualityRouter.post(
  '/inspections/:id/hold',
  requirePermissions('quality:hold'),
  validateRequest({ body: placeHoldSchema }),
  async (req, res, next) => {
    try {
      const holdId = param(req, 'id');
      const hold = await dbStore.withTransaction([`qc:hold:${holdId}`], (db) => {
        const insp = db.inspections.find(
          (i) => i.id === holdId && i.organizationId === req.user!.organizationId,
        );
        if (!insp) throw notFound('Quality Inspection');

        const batchId = req.body.productionBatchId ?? insp.productionBatchId ?? null;
        const lotId = req.body.lotId ?? insp.lotId ?? null;
        if (batchId) {
          const batch = db.batches.find((b) => b.id === batchId);
          if (batch) batch.status = 'QUARANTINED';
        }
        if (lotId) {
          const lot = db.lots.find((l) => l.id === lotId);
          if (lot) lot.status = 'QUARANTINED';
        }

        const now = new Date().toISOString();
        const newHold = {
          id: uuidv4(),
          organizationId: req.user!.organizationId,
          inspectionId: insp.id,
          productionBatchId: batchId,
          lotId,
          reason: req.body.reason,
          status: 'ACTIVE' as const,
          placedById: req.user!.userId,
          placedAt: now,
          releases: [],
        };
        db.qualityHolds.unshift(newHold);
        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'QUALITY_HOLD_PLACED',
          entityType: 'QualityHold',
          entityId: newHold.id,
          requestId: req.requestId,
        });
        return newHold;
      });
      sendSuccess(req, res, hold, 'Quality hold placed', 201);
    } catch (err) {
      next(err);
    }
  },
);

qualityRouter.post(
  '/inspections/:id/release',
  requirePermissions('quality:release'),
  validateRequest({ body: releaseHoldSchema }),
  async (req, res, next) => {
    try {
      const relId = param(req, 'id');
      const released = await dbStore.withTransaction([`qc:release:${relId}`], (db) => {
        // Accept either inspection ID or hold ID
        const hold = db.qualityHolds.find(
          (h) =>
            (h.id === relId || h.inspectionId === relId) &&
            h.organizationId === req.user!.organizationId &&
            h.status === 'ACTIVE',
        );
        if (!hold) throw notFound('Active Quality Hold');

        const now = new Date().toISOString();
        hold.status = 'RELEASED';
        hold.releases.push({
          id: uuidv4(),
          releasedById: req.user!.userId,
          decision: req.body.decision,
          notes: req.body.notes ?? null,
          releasedAt: now,
        });

        if (hold.productionBatchId) {
          const otherActive = db.qualityHolds.some(
            (h) => h.id !== hold.id && h.productionBatchId === hold.productionBatchId && h.status === 'ACTIVE',
          );
          if (!otherActive) {
            const batch = db.batches.find((b) => b.id === hold.productionBatchId);
            if (batch) batch.status = 'RELEASED';
          }
        }
        if (hold.lotId) {
          const lot = db.lots.find((l) => l.id === hold.lotId);
          if (lot) lot.status = 'ACTIVE';
        }

        recordAudit(db, {
          organizationId: req.user!.organizationId,
          actorId: req.user!.userId,
          action: 'QUALITY_HOLD_RELEASED',
          entityType: 'QualityHold',
          entityId: hold.id,
          requestId: req.requestId,
          afterData: { decision: req.body.decision },
        });
        return hold;
      });
      sendSuccess(req, res, released, 'Quality hold released');
    } catch (err) {
      next(err);
    }
  },
);
