<#
.SYNOPSIS
  Restaura un respaldo generado por respaldar.ps1.

.DESCRIPTION
  ATENCIÓN: reemplaza por completo la base de datos indicada en server\.env con el contenido del respaldo.
  Detenga la API antes de restaurar. Antes de reemplazar, toma un respaldo de seguridad del estado actual
  (salvo que se indique -SinRespaldoPrevio).

.EXAMPLE
  .\restaurar.ps1 -Archivo 'C:\Respaldos\Corrales\corrales-control_bascula_corrales-20261222-230000.sql.zip'
#>
param(
  [Parameter(Mandatory = $true)][string]$Archivo,
  [string]$ArchivoEnv = '',
  [string]$DirectorioMysql = '',
  [switch]$SinRespaldoPrevio,
  [switch]$Forzar
)

. (Join-Path $PSScriptRoot 'comun.ps1')
if (-not $ArchivoEnv) { $ArchivoEnv = Join-Path $PSScriptRoot '..\..\server\.env' }

if (-not (Test-Path $Archivo)) { throw "No existe el archivo $Archivo" }
$config = Read-EnvFile $ArchivoEnv
if (-not $config.DB_HOST) { $config.DB_HOST = 'localhost' }
if (-not $config.DB_PORT) { $config.DB_PORT = '3306' }
$base = $config.DB_NAME

if (-not $Forzar) {
  Write-Host "Se reemplazará la base '$base' en $($config.DB_HOST):$($config.DB_PORT) con el contenido de:" -ForegroundColor Yellow
  Write-Host "  $Archivo"
  $respuesta = Read-Host "Escriba RESTAURAR para continuar"
  if ($respuesta -ne 'RESTAURAR') { Write-Host 'Restauración cancelada.'; exit 1 }
}

if (-not $SinRespaldoPrevio) {
  Write-Host 'Respaldo de seguridad del estado actual…'
  & (Join-Path $PSScriptRoot 'respaldar.ps1') -Destino (Join-Path (Split-Path $Archivo) 'antes-de-restaurar') -DiasRetencion 3650 -ArchivoEnv $ArchivoEnv -DirectorioMysql $DirectorioMysql
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo tomar el respaldo de seguridad; la restauración se canceló.' }
}

$mysql = Find-MysqlTool 'mysql' $DirectorioMysql
$temporal = Join-Path ([System.IO.Path]::GetTempPath()) "corrales-restaurar-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $temporal | Out-Null
$opciones = New-MysqlOptionsFile $config
try {
  $sql = $Archivo
  if ($Archivo -like '*.zip') {
    Expand-Archive -Path $Archivo -DestinationPath $temporal
    $sql = (Get-ChildItem $temporal -Filter '*.sql' | Select-Object -First 1).FullName
    if (-not $sql) { throw 'El .zip no contiene un archivo .sql' }
  }
  # El volcado se creó con --databases: incluye CREATE DATABASE/USE con el nombre original.
  $contenidoInicio = Get-Content $sql -TotalCount 40 -Encoding utf8
  $original = ($contenidoInicio | Select-String -Pattern 'CREATE DATABASE .*`([^`]+)`' | Select-Object -First 1).Matches.Groups[1].Value
  if ($original -and $original -ne $base) {
    throw "El respaldo es de la base '$original' y la configuración apunta a '$base'. Ajuste DB_NAME o restaure manualmente."
  }
  Write-Host "Restaurando '$base'…"
  $proceso = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "`"`"$mysql`" --defaults-extra-file=`"$opciones`" -e `"DROP DATABASE IF EXISTS ``$base``;`" && `"$mysql`" --defaults-extra-file=`"$opciones`" < `"$sql`"`"" -NoNewWindow -Wait -PassThru
  if ($proceso.ExitCode -ne 0) { throw "mysql terminó con código $($proceso.ExitCode)" }
  Write-Host 'Restauración terminada. Inicie de nuevo la API.' -ForegroundColor Green
} finally {
  Remove-Item $opciones -ErrorAction SilentlyContinue
  Remove-Item $temporal -Recurse -Force -ErrorAction SilentlyContinue
}

