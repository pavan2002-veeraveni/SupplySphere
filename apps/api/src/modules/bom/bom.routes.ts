import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { Router } from 'express';
import { dbStore } from '../../database/store.js';
import type { SeedDataset } from '../../database/seed-data.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { requirePermissions } from '../../middleware/authorization.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';
import { recordAudit } from '../audit/audit.service.js';

const createBomSchema = z.object({
  productId: z.string().min(1),
  code: z.string().min(2),
  name: z.string().min(2),
  effectiveFrom: z.string().optional(),
  components: z
    .array(
      z.object({
        materialId: z.string().min(1),
        uomId: z.string().default('uom-ea'),
        quantityPerUnit: z.number().positive(),
        scrapFactor: z.number().min(0).max(0.99).default(0),
        isOptional: z.boolean().default(false),
      }),
    )
    .min(1),
});

const addVersionSchema = z.object({
  effectiveFrom: z.string().optional(),
  components: createBomSchema.shape.components,
});

/**
 * Traverses product-material dependency graph via DFS to reject any circular BOM dependency.
 */
function detectCircularBomDependency(
  db: SeedDataset,
  targetProductId: string,
  componentMaterialIds: string[],
): void {
  const product = db.products.find((p: { id: string }) => p.id === targetProductId);
  if (!product) throw notFound('Product');

  // Direct self-cycle: product's own finished material included as component
  if (product.materialId && componentMaterialIds.includes(product.materialId)) {
    throw badRequest(
      `Circular BOM dependency detected: product ${product.sku} cannot reference its own material`,
      [],
      'CIRCULAR_BOM_DEPENDENCY',
    );
  }

  // Transitive cycle check across semi-finished products linked to materials
  const productByMaterialId = new Map<string, string>();
  for (const p of db.products) {
    if (p.materialId) productByMaterialId.set(p.materialId, p.id);
  }

  const visitedProducts = new Set<string>([targetProductId]);
  const stack: string[] = [];

  for (const matId of componentMaterialIds) {
    const childProductId = productByMaterialId.get(matId);
    if (childProductId) stack.push(childProductId);
  }

  while (stack.length > 0) {
    const currentProdId = stack.pop()!;
    if (visitedProducts.has(currentProdId)) {
      throw badRequest(
        `Circular BOM dependency detected involving product ${currentProdId}`,
        [],
        'CIRCULAR_BOM_DEPENDENCY',
      );
    }
    visitedProducts.add(currentProdId);

    const childBoms = db.bomHeaders.filter((b: { productId: string }) => b.productId === currentProdId);
    for (const hdr of childBoms) {
      for (const ver of hdr.versions) {
        if (ver.status === 'ARCHIVED') continue;
        for (const comp of ver.components) {
          const nextProdId = productByMaterialId.get(comp.materialId);
          if (nextProdId) {
            if (nextProdId === targetProductId || visitedProducts.has(nextProdId)) {
              throw badRequest(
                `Circular BOM dependency detected through component ${comp.materialId}`,
                [],
                'CIRCULAR_BOM_DEPENDENCY',
              );
            }
            stack.push(nextProdId);
          }
        }
      }
    }
  }
}

export const bomService = {
  list(organizationId: string) {
    return dbStore.data.bomHeaders.filter((b) => b.organizationId === organizationId);
  },

  listProducts(organizationId: string) {
    return dbStore.data.products.filter((p) => p.organizationId === organizationId);
  },

  async create(organizationId: string, actorId: string, input: z.infer<typeof createBomSchema>, requestId?: string) {
    return dbStore.withTransaction([`bom:${organizationId}`], (db) => {
      if (db.bomHeaders.some((b) => b.organizationId === organizationId && b.code.toLowerCase() === input.code.toLowerCase())) {
        throw conflict(`BOM code ${input.code} already exists`);
      }

      for (const comp of input.components) {
        if (!db.materials.some((m) => m.id === comp.materialId && m.organizationId === organizationId)) {
          throw notFound(`Material ${comp.materialId}`);
        }
      }

      detectCircularBomDependency(
        db,
        input.productId,
        input.components.map((c) => c.materialId),
      );

      const now = new Date().toISOString();
      const headerId = uuidv4();
      const versionId = uuidv4();
      const header = {
        id: headerId,
        organizationId,
        productId: input.productId,
        code: input.code.toUpperCase(),
        name: input.name,
        versions: [
          {
            id: versionId,
            bomHeaderId: headerId,
            versionNumber: 1,
            status: 'DRAFT' as const,
            effectiveFrom: input.effectiveFrom ?? now,
            effectiveTo: null,
            isActive: false,
            approvedById: null,
            approvedAt: null,
            components: input.components.map((c) => ({ id: uuidv4(), ...c })),
            createdAt: now,
            updatedAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      db.bomHeaders.unshift(header);
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'BOM_CREATED',
        entityType: 'BomHeader',
        entityId: header.id,
        requestId,
        afterData: { code: header.code, versionNumber: 1 },
      });
      return header;
    });
  },

  async addVersion(
    organizationId: string,
    actorId: string,
    bomHeaderId: string,
    input: z.infer<typeof addVersionSchema>,
    requestId?: string,
  ) {
    return dbStore.withTransaction([`bom:${bomHeaderId}`], (db) => {
      const header = db.bomHeaders.find((b) => b.id === bomHeaderId && b.organizationId === organizationId);
      if (!header) throw notFound('BOM Header');

      detectCircularBomDependency(
        db,
        header.productId,
        input.components.map((c) => c.materialId),
      );

      const nextNum = Math.max(0, ...header.versions.map((v) => v.versionNumber)) + 1;
      const now = new Date().toISOString();
      const ver = {
        id: uuidv4(),
        bomHeaderId: header.id,
        versionNumber: nextNum,
        status: 'DRAFT' as const,
        effectiveFrom: input.effectiveFrom ?? now,
        effectiveTo: null,
        isActive: false,
        approvedById: null,
        approvedAt: null,
        components: input.components.map((c) => ({ id: uuidv4(), ...c })),
        createdAt: now,
        updatedAt: now,
      };
      header.versions.push(ver);
      header.updatedAt = now;
      recordAudit(db, {
        organizationId,
        actorId,
        action: 'BOM_VERSION_CREATED',
        entityType: 'BomVersion',
        entityId: ver.id,
        requestId,
        afterData: { bomHeaderId: header.id, versionNumber: nextNum },
      });
      return ver;
    });
  },

  async approveVersion(
    organizationId: string,
    actorId: string,
    bomIdOrVersionId: string,
    versionIdParam?: string,
    requestId?: string,
  ) {
    return dbStore.withTransaction([`bom:${bomIdOrVersionId}`], (db) => {
      let targetHeader = db.bomHeaders.find((b) => b.id === bomIdOrVersionId && b.organizationId === organizationId);
      let targetVer = targetHeader?.versions.find((v) =>
        versionIdParam ? v.id === versionIdParam : v.status === 'DRAFT' || v.status === 'PENDING_APPROVAL',
      );

      if (!targetHeader) {
        for (const hdr of db.bomHeaders.filter((b) => b.organizationId === organizationId)) {
          const found = hdr.versions.find((v) => v.id === bomIdOrVersionId);
          if (found) {
            targetHeader = hdr;
            targetVer = found;
            break;
          }
        }
      }

      if (!targetHeader || !targetVer) throw notFound('BOM Version');

      const now = new Date().toISOString();
      for (const v of targetHeader.versions) {
        if (v.id !== targetVer.id && v.isActive) {
          v.isActive = false;
          v.status = 'ARCHIVED';
          v.effectiveTo = now;
        }
      }

      targetVer.status = 'APPROVED';
      targetVer.isActive = true;
      targetVer.approvedById = actorId;
      targetVer.approvedAt = now;
      targetVer.updatedAt = now;

      recordAudit(db, {
        organizationId,
        actorId,
        action: 'BOM_VERSION_APPROVED',
        entityType: 'BomVersion',
        entityId: targetVer.id,
        requestId,
        afterData: { bomHeaderId: targetHeader.id, versionNumber: targetVer.versionNumber, status: 'APPROVED' },
      });
      return targetVer;
    });
  },
};

export const bomRouter = Router();
bomRouter.use(authenticationMiddleware);

bomRouter.get('/products', requirePermissions('bom:read', 'work_orders:read'), (req, res) => {
  sendSuccess(req, res, bomService.listProducts(req.user!.organizationId), 'Products retrieved');
});

bomRouter.get('/products/:id/variants', requirePermissions('bom:read', 'work_orders:read'), (req, res) => {
  const prodId = param(req, 'id');
  const variants = dbStore.data.productVariants.filter((v) => v.productId === prodId);
  sendSuccess(req, res, variants, 'Product variants retrieved');
});

bomRouter.post(
  '/products/:id/variants',
  requirePermissions('bom:write'),
  validateRequest({
    body: z.object({
      sku: z.string().min(2),
      name: z.string().min(2),
      attributes: z.record(z.unknown()).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const prodId = param(req, 'id');
      const created = await dbStore.withTransaction([`prod:${prodId}`], (db) => {
        if (!db.products.some((p) => p.id === prodId && p.organizationId === req.user!.organizationId)) {
          throw notFound('Product');
        }
        const v = {
          id: uuidv4(),
          productId: prodId,
          sku: req.body.sku.toUpperCase(),
          name: req.body.name,
          attributes: req.body.attributes ?? {},
        };
        db.productVariants.push(v);
        return v;
      });
      sendSuccess(req, res, created, 'Product variant created', 201);
    } catch (err) {
      next(err);
    }
  },
);

bomRouter.get('/', requirePermissions('bom:read'), (req, res) => {
  sendSuccess(req, res, bomService.list(req.user!.organizationId), 'BOM headers retrieved');
});

bomRouter.post(
  '/',
  requirePermissions('bom:write'),
  validateRequest({ body: createBomSchema }),
  async (req, res, next) => {
    try {
      const created = await bomService.create(
        req.user!.organizationId,
        req.user!.userId,
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, created, 'BOM created', 201);
    } catch (err) {
      next(err);
    }
  },
);

bomRouter.post(
  '/:id/versions',
  requirePermissions('bom:write'),
  validateRequest({ body: addVersionSchema }),
  async (req, res, next) => {
    try {
      const ver = await bomService.addVersion(
        req.user!.organizationId,
        req.user!.userId,
        param(req, 'id'),
        req.body,
        req.requestId,
      );
      sendSuccess(req, res, ver, 'BOM version created', 201);
    } catch (err) {
      next(err);
    }
  },
);

bomRouter.post('/:id/approve', requirePermissions('bom:approve'), async (req, res, next) => {
  try {
    const versionId = typeof req.body?.versionId === 'string' ? req.body.versionId : undefined;
    const approved = await bomService.approveVersion(
      req.user!.organizationId,
      req.user!.userId,
      param(req, 'id'),
      versionId,
      req.requestId,
    );
    sendSuccess(req, res, approved, 'BOM version approved and activated');
  } catch (err) {
    next(err);
  }
});
