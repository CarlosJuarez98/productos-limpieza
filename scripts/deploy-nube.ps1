# Deploy codigo productos-limpieza a OCI (sin sync de datos).
#   powershell -ExecutionPolicy Bypass -File .\scripts\deploy-nube.ps1

param(
  [string]$SshKey = "A:\Descargas\ssh-key-2026-09-07.key",
  [string]$VmHost = "opc@163.192.146.143",
  [string]$RemoteDir = "~/productos-limpieza"
)

$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$SshOpts = @("-i", $SshKey, "-o", "StrictHostKeyChecking=no", "-o", "BatchMode=yes")
$tar = Join-Path $env:TEMP "productos-deploy.tar"

function Bump-NgswPatch([string]$NgswPath) {
  if (-not (Test-Path $NgswPath)) { throw "Falta $NgswPath (versionado PWA)" }
  $raw = Get-Content -LiteralPath $NgswPath -Raw -Encoding UTF8
  if ($raw -notmatch '"version"\s*:\s*"(\d+)\.(\d+)\.(\d+)"') {
    throw "No se halló appData.version en $NgswPath"
  }
  $nueva = "$($Matches[1]).$($Matches[2]).$([int]$Matches[3] + 1)"
  $actualizado = [regex]::Replace($raw, '"version"\s*:\s*"\d+\.\d+\.\d+"', "`"version`": `"$nueva`"", 1)
  [System.IO.File]::WriteAllText($NgswPath, $actualizado)
  Write-Host "PWA version → $nueva" -ForegroundColor Green
}

Write-Host "== Deploy productos-limpieza (codigo) ==" -ForegroundColor Cyan
Push-Location $Root
Bump-NgswPatch (Join-Path $Root "frontend\ngsw-config.json")
tar -cf $tar backend/pom.xml backend/src frontend/src frontend/ngsw-config.json docker-compose.cloud-atp.yml Dockerfile Caddyfile
Pop-Location
scp @SshOpts $tar "${VmHost}:~/productos-deploy.tar"

$remote = @"
set -e
cd $RemoteDir
tar -xf ~/productos-deploy.tar
rm -f ~/productos-deploy.tar
docker network inspect control-gastos_default >/dev/null 2>&1 || docker network create control-gastos_default
docker network inspect mesa-lista_default >/dev/null 2>&1 || docker network create mesa-lista_default
docker network inspect taximetro_default >/dev/null 2>&1 || docker network create taximetro_default
docker compose -f docker-compose.cloud-atp.yml --env-file .env.cloud up -d --build
docker network connect control-gastos_default productos-limpieza-caddy 2>/dev/null || true
docker network connect mesa-lista_default productos-limpieza-caddy 2>/dev/null || true
docker network connect taximetro_default productos-limpieza-caddy 2>/dev/null || true
# Spring+ATP suele tardar ~60s; dejamos margen (~3 min).
# Brace expansion bash (evitar subexpresiones $() — PowerShell las evalúa en el here-string).
for i in {1..36}; do
  if docker exec productos-limpieza-caddy wget -qO- -T 5 http://productos-limpieza-api:8083/api/health 2>/dev/null | grep -q UP; then
    echo HEALTH_OK
    exit 0
  fi
  sleep 5
done
echo HEALTH_TIMEOUT
exit 1
"@
# CR/BOM rompen bash remoto. Escribir script temp UTF-8 sin BOM y mandarlo por scp+bash.
$remote = ($remote -replace "`r`n", "`n" -replace "`r", "`n").TrimStart([char]0xFEFF)
$remoteSh = Join-Path $env:TEMP "productos-deploy-remote.sh"
[System.IO.File]::WriteAllText($remoteSh, $remote, [System.Text.UTF8Encoding]::new($false))
scp @SshOpts $remoteSh "${VmHost}:~/productos-deploy-remote.sh"
Remove-Item -Force $remoteSh -ErrorAction SilentlyContinue
ssh @SshOpts $VmHost 'tr -d ''\r'' < ~/productos-deploy-remote.sh | bash; ec=$?; rm -f ~/productos-deploy-remote.sh; exit $ec'
if ($LASTEXITCODE -ne 0) { throw "Deploy productos-limpieza fallo (exit $LASTEXITCODE)" }
Write-Host "Listo." -ForegroundColor Green
