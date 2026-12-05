param(
  [string]$PgBin = "C:\Program Files\PostgreSQL\18\bin",
  [string]$PgHost = "127.0.0.1",
  [int]$PgPort = 55432,
  [string]$PgUser = "supplysphere",
  [string]$PgDatabase = "supplysphere",
  [string]$BackupDir = ".\backups"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$dumpFile = Join-Path $BackupDir "supplysphere_$timestamp.dump"

Write-Host "[Backup] Dumping $PgDatabase from ${PgHost}:${PgPort} to $dumpFile..."
& (Join-Path $PgBin "pg_dump.exe") -h $PgHost -p $PgPort -U $PgUser -Fc -f $dumpFile $PgDatabase
$hash = (Get-FileHash -Path $dumpFile -Algorithm SHA256).Hash
Set-Content -Path "$dumpFile.sha256" -Value "$hash  $(Split-Path $dumpFile -Leaf)"
Write-Host "[Backup] Completed: $dumpFile (SHA256: $hash)"
Write-Output $dumpFile
