#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <backup_file.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
if [ -f "${BACKUP_FILE}.sha256" ]; then
  echo "[Restore] Verifying checksum..."
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-supplysphere}"
PGDATABASE="${PGDATABASE:-supplysphere}"

echo "[Restore] Restoring ${BACKUP_FILE} into ${PGDATABASE}..."
gunzip -c "$BACKUP_FILE" | pg_restore -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" --clean --if-exists
echo "[Restore] Database restore complete."
