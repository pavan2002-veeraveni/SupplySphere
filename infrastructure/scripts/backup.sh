#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-supplysphere}"
PGDATABASE="${PGDATABASE:-supplysphere}"

BACKUP_FILE="${BACKUP_DIR}/supplysphere_${TIMESTAMP}.sql.gz"
echo "[Backup] Dumping ${PGDATABASE} from ${PGHOST}:${PGPORT} to ${BACKUP_FILE}..."
pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -Fc "$PGDATABASE" | gzip > "$BACKUP_FILE"
sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
echo "[Backup] Completed: ${BACKUP_FILE}"
