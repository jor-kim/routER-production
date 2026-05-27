<#
.SYNOPSIS
  Connect to RDS through an SSM port-forward (localhost:5432) and run psql or apply a SQL file.

.DESCRIPTION
  Prerequisites:
  1. In another terminal, start SSM port forwarding (leave it running):
     aws ssm start-session --target <BastionInstanceId> `
       --document-name AWS-StartPortForwardingSessionToRemoteHost `
       --parameters host=<DBEndpoint>,portNumber=5432,localPortNumber=5432

  2. Set the secret id (same as Secrets Manager name, default in stack is routER-prod-db):
     $env:ROUTER_DB_SECRET_ID = "routER-prod-db"

  Examples:
    Interactive shell:
      .\scripts\psql-via-tunnel.ps1

    Run a file (paths are relative to AWS_Infrastructure):
      .\scripts\psql-via-tunnel.ps1 -File public-schema\temp.sql

    Extra psql args:
      .\scripts\psql-via-tunnel.ps1 -File public-schema\init.sql -PsqlArgs @("-v","ON_ERROR_STOP=1")
#>
param(
  [string] $File,
  [string] $SecretId = $env:ROUTER_DB_SECRET_ID,
  [string] $DbHost = "127.0.0.1",
  [int] $Port = 5432,
  [string] $DbName = "routerDB",
  [string] $User = "postgres",
  [string[]] $PsqlArgs = @("-v", "ON_ERROR_STOP=1")
)

$ErrorActionPreference = "Stop"

$infraRoot = Split-Path $PSScriptRoot -Parent
Set-Location $infraRoot

if (-not $SecretId -or $SecretId.Trim().Length -eq 0) {
  Write-Host @"

Set the Secrets Manager id for the DB password, then retry.

  PowerShell:
    `$env:ROUTER_DB_SECRET_ID = "routER-prod-db"

  Or pass -SecretId:
    .\scripts\psql-via-tunnel.ps1 -SecretId routER-prod-db -File public-schema\temp.sql

List secrets (find the RDS one):
  aws secretsmanager list-secrets --query "SecretList[?contains(Name, 'routER') || contains(Name, 'router')].[Name]" --output text

"@ -ForegroundColor Yellow
  exit 1
}

$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) {
  $candidates = @(
    "${env:ProgramFiles}\PostgreSQL\16\bin\psql.exe",
    "${env:ProgramFiles}\PostgreSQL\17\bin\psql.exe",
    "${env:ProgramFiles}\PostgreSQL\15\bin\psql.exe"
  )
  foreach ($c in $candidates) {
    if (Test-Path $c) {
      $psql = @{ Source = $c }
      break
    }
  }
}
if (-not $psql) {
  Write-Error "psql not found. Install PostgreSQL client tools, e.g. winget install PostgreSQL.PostgreSQL, then reopen the terminal."
  exit 1
}

Write-Host "Fetching DB password from Secrets Manager ($SecretId)..." -ForegroundColor Cyan
$secretJson = aws secretsmanager get-secret-value --secret-id $SecretId --query SecretString --output text
if ($LASTEXITCODE -ne 0 -or -not $secretJson) {
  Write-Error "aws secretsmanager get-secret-value failed. Check AWS CLI profile and secret id."
  exit 1
}

$parsed = $secretJson | ConvertFrom-Json
$env:PGPASSWORD = $parsed.password
if (-not $env:PGPASSWORD) {
  Write-Error "Secret did not contain a password field."
  exit 1
}

# RDS uses SSL; tunnel is still encrypted end-to-end. Avoid Windows GSS noise.
$env:PGGSSENCMODE = "disable"

# Connection URI: sslmode=require matches rds.force_ssl; PGPASSWORD supplies the password
$conn = "postgresql://${User}@${DbHost}:${Port}/${DbName}?sslmode=require"

$exe = $psql.Source
if (-not $exe) { $exe = "psql" }

if ($File) {
  $full = Join-Path $infraRoot $File
  if (-not (Test-Path $full)) {
    Write-Error "SQL file not found: $full (cwd: $infraRoot)"
    exit 1
  }
  Write-Host "Running psql with file: $full" -ForegroundColor Cyan
  & $exe @PsqlArgs -f $full "$conn"
} else {
  Write-Host "Opening interactive psql (\\q to quit)..." -ForegroundColor Cyan
  & $exe "$conn"
}

exit $LASTEXITCODE
