import type { AuthUser } from '../middleware/authentication.middleware.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: AuthUser;
    }
  }
}

export {};
