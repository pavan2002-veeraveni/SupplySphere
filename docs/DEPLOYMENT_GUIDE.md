# SupplySphere — Deployment Guide

## 1. Prerequisites
- Docker Engine & Docker Compose v2+
- PostgreSQL 16 (containerized or managed)
- Redis 7 (containerized or managed)

## 2. Environment Setup
1. Copy `.env.example` to `.env` and replace all `CHANGE_ME_*` secrets with strong generated values.
2. Start the development stack:
   ```bash
   docker compose up --build -d
   ```
3. Apply PostgreSQL migrations and seed initial demo data:
   ```bash
   docker compose exec api npx prisma migrate deploy
   docker compose exec api npm run prisma:seed
   ```
4. Production deployment using Nginx reverse proxy:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
   ```

## 3. Health & Readiness Verification
- Core API: `GET http://localhost:4000/health` and `GET http://localhost:4000/ready`
- Planning Service: `GET http://localhost:8000/health` and `GET http://localhost:8000/ready`
- Frontend: `GET http://localhost:3000/api/health`
