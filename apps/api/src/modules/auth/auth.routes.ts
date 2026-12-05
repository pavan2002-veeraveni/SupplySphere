import { Router } from 'express';
import { env } from '../../config/env.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { unauthorized } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import {
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  refreshSchema,
} from './auth.schema.js';
import { authService } from './auth.service.js';

export const authRouter = Router();

function setRefreshCookie(res: import('express').Response, token: string) {
  res.cookie('ss_refresh', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
}

authRouter.post('/login', validateRequest({ body: loginSchema }), async (req, res, next) => {
  try {
    const result = await authService.login(req.body.email, req.body.password, req.requestId, req.ip);
    setRefreshCookie(res, result.refreshToken);
    sendSuccess(req, res, result, 'Authenticated successfully');
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', validateRequest({ body: refreshSchema }), async (req, res, next) => {
  try {
    const rawToken = req.body.refreshToken ?? req.cookies?.ss_refresh;
    if (!rawToken) throw unauthorized('Refresh token is required');
    const result = await authService.refresh(rawToken, req.requestId);
    setRefreshCookie(res, result.refreshToken);
    sendSuccess(req, res, result, 'Token refreshed');
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticationMiddleware, async (req, res, next) => {
  try {
    const rawToken = req.body?.refreshToken ?? req.cookies?.ss_refresh;
    await authService.logout(req.user!.userId, rawToken, req.requestId);
    res.clearCookie('ss_refresh', { path: '/api/v1/auth' });
    sendSuccess(req, res, { loggedOut: true }, 'Logged out');
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticationMiddleware, (req, res) => {
  const profile = authService.getProfile(req.user!.userId);
  sendSuccess(req, res, profile, 'Profile retrieved');
});

authRouter.post(
  '/password-reset/request',
  validateRequest({ body: passwordResetRequestSchema }),
  (req, res) => {
    const result = authService.requestPasswordReset(req.body.email);
    sendSuccess(req, res, result, 'If the account exists, reset instructions were generated');
  },
);

authRouter.post(
  '/password-reset/confirm',
  validateRequest({ body: passwordResetConfirmSchema }),
  async (req, res, next) => {
    try {
      const result = await authService.confirmPasswordReset(
        req.body.email,
        req.body.resetToken,
        req.body.newPassword,
      );
      sendSuccess(req, res, result, 'Password updated successfully');
    } catch (err) {
      next(err);
    }
  },
);
