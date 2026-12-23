<#
.SYNOPSIS
  Respaldo completo de la base de datos del Control Operativo de Báscula y Corrales.

.DESCRIPTION
  Ejecuta mysqldump con una transacción consistente (no bloquea la operación), comprime el resultado
  en un .zip con la fecha y hora, verifica que el respaldo esté completo y elimina los respaldos
  más antiguos que el periodo de retención. Deja un registro en respaldo.log dentro del destino.

.EXAMPLE
  .\respaldar.ps1 -Destino 'D:\Respaldos\Corrales' -DiasRetencion 30
#>
param(
  [string]$Destino = 'C:\Respaldos\Corrales',
  [int]$DiasRetencion = 30,
  [string]$ArchivoEnv = '',
  [string]$DirectorioMysql = ''
)

. (Join-Path $PSScriptRoot 'comun.ps1')
if (-not $ArchivoEnv) { $ArchivoEnv = Join-Path $PSScriptRoot '..\..\server\.env' }

New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$log = Join-Path $Destino 'respaldo.log'
$config = Read-EnvFile $ArchivoEnv
if (-not $config.DB_HOST) { $config.DB_HOST = 'localhost' }
if (-not $config.DB_PORT) { $config.DB_PORT = '3306' }
$base = $config.DB_NAME
if (-not $base) { throw 'DB_NAME no está definido en server\.env' }

$mysqldump = Find-MysqlTool 'mysqldump' $DirectorioMysql
$marca = Get-Date -Format 'yyyyMMdd-HHmmss'
$sql = Join-Path $Destino "corrales-$base-$marca.sql"
$zip = "$sql.zip"
$opciones = New-MysqlOptionsFile $config

try {
  Write-Log $log "Inicio del respaldo de '$base' en $($config.DB_HOST):$($config.DB_PORT)"
  $argumentos = @(
    "--defaults-extra-file=$opciones", '--single-transaction', '--quick', '--routines', '--triggers', '--events',
    '--hex-blob', '--set-gtid-purged=OFF', '--no-tablespaces', "--result-file=$sql", '--databases', $base
  )
  $errorTmp = [System.IO.Path]::GetTempFileName()
  $proceso = Start-Process -FilePath $mysqldump -ArgumentList $argumentos -NoNewWindow -Wait -PassThru -RedirectStandardError $errorTmp
  $errores = Get-Content $errorTmp -Raw -ErrorAction SilentlyContinue
  Remove-Item $errorTmp -ErrorAction SilentlyContinue
  if ($proceso.ExitCode -ne 0) {
    # Versiones de mysqldump sin --set-gtid-purged (MariaDB): reintentar sin esa opción.
    if ($errores -match 'set-gtid-purged') {
      $argumentos = $argumentos | Where-Object { $_ -ne '--set-gtid-purged=OFF' }
      $proceso = Start-Process -FilePath $mysqldump -ArgumentList $argumentos -NoNewWindow -Wait -PassThru
    }
    if ($proceso.ExitCode -ne 0) { throw "mysqldump terminó con código $($proceso.ExitCode). $errores" }
  }

  # Un volcado completo termina con la marca "Dump completed".
  $final = Get-Content $sql -Tail 3 -Encoding utf8
  if (-not ($final -match 'Dump completed')) { throw 'El archivo de respaldo está incompleto (falta la marca de finalización).' }

  Compress-Archive -Path $sql -DestinationPath $zip -CompressionLevel Optimal -Force
  Remove-Item $sql
  $tamano = [math]::Round((Get-Item $zip).Length / 1MB, 2)
  Write-Log $log "Respaldo correcto: $zip ($tamano MB)"

  $limite = (Get-Date).AddDays(-$DiasRetencion)
  Get-ChildItem $Destino -Filter 'corrales-*.sql.zip' | Where-Object { $_.LastWriteTime -lt $limite } | ForEach-Object {
    Remove-Item $_.FullName
    Write-Log $log "Eliminado por retención ($DiasRetencion días): $($_.Name)"
  }
} catch {
  Write-Log $log "ERROR: $($_.Exception.Message)"
  if (Test-Path $sql) { Remove-Item $sql -ErrorAction SilentlyContinue }
  exit 1
} finally {
  Remove-Item $opciones -ErrorAction SilentlyContinue
}
exit 0

