# SupplySphere — Application Security Architecture

1. **Authentication:** Passwords hashed via `bcryptjs`; short-lived JWT access tokens (`15m`); rotating refresh tokens stored as SHA-256 hashes with family-wide revocation on reuse detection (`TOKEN_REUSE_DETECTED`).
2. **Authorization:** Server-side RBAC + permission checks + plant/warehouse/supplier scope checks + monetary PO approval limits.
3. **Input & Transport Security:** Zod validation (Express), Pydantic validation (FastAPI), Helmet headers, strict CORS origin, express-rate-limit on `/auth`, parameterized Prisma/SQLAlchemy queries (no raw string interpolation).
4. **Data Protection & Redaction:** Pino logger redacts `authorization`, `cookie`, `password`, `passwordHash`, `refreshToken`, and `secret`. API responses never include password hashes or internal stack traces.
5. **Service-to-Service & Webhooks:** Internal FastAPI endpoints require `X-Internal-Service-Key` verified with constant-time `hmac.compare_digest`. Inbound webhooks verify `X-Webhook-Signature` HMAC-SHA256 digests with `crypto.timingSafeEqual`.
6. **Development Credentials Policy:** Demo accounts (`SupplySphere!2026`) are strictly for local/dev evaluation and must be rotated before staging/production deployment.
