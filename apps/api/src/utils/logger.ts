import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'refreshToken',
      'token',
      'secret',
      '*.password',
      '*.passwordHash',
      '*.refreshToken',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'supplysphere-api',
    env: env.NODE_ENV,
  },
});
