param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [string]$PgBin = "C:\Program Files\PostgreSQL\18\bin",
  [string]$PgHost = "127.0.0.1",
  [int]$PgPort = 55432,
  [string]$PgUser = "supplysphere",
  [string]$PgDatabase = "supplysphere"
)

$ErrorActionPreference = "Stop"
$shaFile = "$BackupFile.sha256"
if (Test-Path $shaFile) {
  $expected = ((Get-Content $shaFile -Raw).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -Path $BackupFile -Algorithm SHA256).Hash
  if ($expected -ne $actual) {
    throw "SHA256 checksum mismatch! Expected $expected, got $actual"
  }
  Write-Host "[Restore] SHA256 checksum verified: $actual"
}

Write-Host "[Restore] Restoring $BackupFile into $PgDatabase..."
& (Join-Path $PgBin "pg_restore.exe") -h $PgHost -p $PgPort -U $PgUser -d $PgDatabase --clean --if-exists $BackupFile
Write-Host "[Restore] Completed cleanly."
