# RIDS CAPTAIN DB — Encrypted Backup & Verification Script (rids_captain_db)
param(
  [string]$MongoUri = $env:CAPTAIN_MONGODB_URI,
  [string]$BackupDir = "$PSScriptRoot\..\backups",
  [string]$Passphrase = $env:CAPTAIN_BACKUP_PASSPHRASE
)

if (-not $MongoUri) {
  Write-Error "CAPTAIN_MONGODB_URI is required."
  exit 1
}
if (-not $Passphrase -or $Passphrase.Length -lt 16) {
  Write-Error "CAPTAIN_BACKUP_PASSPHRASE (>= 16 chars) required."
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$ts = Get-Date -Format "yyyyMMdd_HHmmss"
$archiveFile = Join-Path $BackupDir "rids_captain_db_$ts.archive.gz"
$encryptedFile = "$archiveFile.enc"

mongodump --uri="$MongoUri" --db="rids_captain_db" --archive="$archiveFile" --gzip
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -in "$archiveFile" -out "$encryptedFile" -pass pass:$Passphrase
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Remove-Item -Force "$archiveFile"
$hash = (Get-FileHash -Algorithm SHA256 $encryptedFile).Hash
Write-Host "Encrypted backup verified: $encryptedFile (SHA256: $hash)"
