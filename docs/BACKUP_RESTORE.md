# SupplySphere — Backup & Restore Procedures

## 1. Automated PostgreSQL Backup
Script: `infrastructure/scripts/backup.sh`
- Executes `pg_dump -Fc` piped through `gzip` and generates a `.sha256` integrity checksum file.
- Schedule daily via cron or Kubernetes CronJob with off-site encrypted object storage retention.

## 2. Database Restore & Integrity Verification
Script: `infrastructure/scripts/restore.sh <backup_file.sql.gz>`
1. Verifies SHA-256 checksum before touching the target database.
2. Runs `pg_restore --clean --if-exists` into the target database.
3. Post-restore verification:
   - Run `SELECT COUNT(*) FROM inventory_ledger;` and reconcile sums against `inventory_balances`.
   - Verify `GET /ready` returns `200` on both `api` and `planning-service`.
