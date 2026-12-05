import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { dbStore } from '../../database/store.js';
import type { UserRecord } from '../../database/types.js';
import { badRequest, unauthorized } from '../../utils/errors.js';
import { recordAudit } from '../audit/audit.service.js';

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function signAccessToken(user: UserRecord): string {
  return jwt.sign(
    {
      sub: user.id,
      orgId: user.organizationId,
      roles: user.roles,
      tokenVersion: user.tokenVersion,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
  );
}

function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles,
    permissions: user.permissions,
    plantIds: user.plantIds,
    warehouseIds: user.warehouseIds,
    supplierId: user.supplierId ?? null,
    approvalLimit: user.approvalLimit,
  };
}

const resetTokens = new Map<string, { email: string; tokenHash: string; expiresAt: number }>();

export const authService = {
  async login(email: string, password: string, requestId?: string, ipAddress?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = dbStore.data.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || !user.isActive) {
      throw unauthorized('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw unauthorized('Invalid email or password');
    }

    const rawRefresh = `${uuidv4()}.${crypto.randomBytes(32).toString('hex')}`;
    const familyId = uuidv4();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await dbStore.withTransaction([`auth:${user.id}`], (db) => {
      db.refreshTokens.push({
        id: uuidv4(),
        userId: user.id,
        tokenHash: hashToken(rawRefresh),
        familyId,
        expiresAt,
        revokedAt: null,
        replacedById: null,
        createdAt: new Date().toISOString(),
      });
      recordAudit(db, {
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
        requestId,
        ipAddress,
      });
    });

    return {
      accessToken: signAccessToken(user),
      refreshToken: rawRefresh,
      user: sanitizeUser(user),
    };
  },

  async refresh(rawRefreshToken: string, requestId?: string) {
    const tokenHash = hashToken(rawRefreshToken);

    const outcome = await dbStore.withTransaction(['auth:refresh'], (db) => {
      const existing = db.refreshTokens.find((t) => t.tokenHash === tokenHash);
      if (!existing) {
        return { error: 'INVALID' as const };
      }

      // Reuse detection: revoke entire token family and commit before throwing 401
      if (existing.revokedAt) {
        for (const t of db.refreshTokens) {
          if (t.familyId === existing.familyId && !t.revokedAt) {
            t.revokedAt = new Date().toISOString();
          }
        }
        const user = db.users.find((u) => u.id === existing.userId);
        if (user) {
          user.tokenVersion += 1;
          recordAudit(db, {
            organizationId: user.organizationId,
            actorId: user.id,
            action: 'AUTH_REFRESH_TOKEN_REUSE_DETECTED',
            entityType: 'RefreshToken',
            entityId: existing.id,
            requestId,
          });
        }
        return { error: 'REUSE_DETECTED' as const };
      }

      if (new Date(existing.expiresAt).getTime() < Date.now()) {
        return { error: 'EXPIRED' as const };
      }

      const user = db.users.find((u) => u.id === existing.userId && u.isActive);
      if (!user) {
        return { error: 'INACTIVE' as const };
      }

      const nextRawRefresh = `${uuidv4()}.${crypto.randomBytes(32).toString('hex')}`;
      const nextId = uuidv4();
      existing.revokedAt = new Date().toISOString();
      existing.replacedById = nextId;

      db.refreshTokens.push({
        id: nextId,
        userId: user.id,
        tokenHash: hashToken(nextRawRefresh),
        familyId: existing.familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        revokedAt: null,
        replacedById: null,
        createdAt: new Date().toISOString(),
      });

      return {
        error: null,
        payload: {
          accessToken: signAccessToken(user),
          refreshToken: nextRawRefresh,
          user: sanitizeUser(user),
        },
      };
    });

    if (outcome.error === 'INVALID') throw unauthorized('Invalid refresh token');
    if (outcome.error === 'REUSE_DETECTED') {
      throw unauthorized('Refresh token reuse detected; session family revoked', 'TOKEN_REUSE_DETECTED');
    }
    if (outcome.error === 'EXPIRED') throw unauthorized('Refresh token expired');
    if (outcome.error === 'INACTIVE') throw unauthorized('User inactive or missing');
    return outcome.payload;
  },

  async logout(userId: string, rawRefreshToken?: string, requestId?: string) {
    await dbStore.withTransaction([`auth:${userId}`], (db) => {
      const user = db.users.find((u) => u.id === userId);
      if (user) {
        user.tokenVersion += 1;
        recordAudit(db, {
          organizationId: user.organizationId,
          actorId: user.id,
          action: 'AUTH_LOGOUT',
          entityType: 'User',
          entityId: user.id,
          requestId,
        });
      }
      if (rawRefreshToken) {
        const tokenHash = hashToken(rawRefreshToken);
        const rt = db.refreshTokens.find((t) => t.tokenHash === tokenHash);
        if (rt && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
      } else {
        for (const rt of db.refreshTokens) {
          if (rt.userId === userId && !rt.revokedAt) rt.revokedAt = new Date().toISOString();
        }
      }
    });
  },

  getProfile(userId: string) {
    const user = dbStore.data.users.find((u) => u.id === userId && u.isActive);
    if (!user) throw unauthorized('User not found');
    return sanitizeUser(user);
  },

  requestPasswordReset(email: string) {
    const normalized = email.trim().toLowerCase();
    const user = dbStore.data.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) {
      // Never leak email existence
      return { sent: true };
    }
    const rawToken = crypto.randomBytes(16).toString('hex');
    resetTokens.set(normalized, {
      email: normalized,
      tokenHash: hashToken(rawToken),
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return {
      sent: true,
      // Exposed only in non-production for dev/test automation
      ...(env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
    };
  },

  async confirmPasswordReset(email: string, token: string, newPassword: string) {
    const normalized = email.trim().toLowerCase();
    const entry = resetTokens.get(normalized);
    if (!entry || entry.expiresAt < Date.now() || entry.tokenHash !== hashToken(token)) {
      throw badRequest('Invalid or expired password reset token');
    }
    const newHash = await bcrypt.hash(newPassword, 10);
    await dbStore.withTransaction(['auth:reset'], (db) => {
      const user = db.users.find((u) => u.email.toLowerCase() === normalized);
      if (user) {
        user.passwordHash = newHash;
        user.tokenVersion += 1;
        user.updatedAt = new Date().toISOString();
      }
    });
    resetTokens.delete(normalized);
    return { reset: true };
  },
};
