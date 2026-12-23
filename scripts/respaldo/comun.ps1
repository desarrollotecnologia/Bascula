# Funciones compartidas por los scripts de respaldo y restauración.
# Lee la conexión de server\.env para no duplicar credenciales.

$ErrorActionPreference = 'Stop'

function Read-EnvFile([string]$Ruta) {
  if (-not (Test-Path $Ruta)) { throw "No se encontró el archivo de configuración $Ruta" }
  $valores = @{}
  foreach ($linea in Get-Content $Ruta -Encoding utf8) {
    if ($linea -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') {
      $valores[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
  }
  return $valores
}

function Find-MysqlTool([string]$Nombre, [string]$Directorio) {
  if ($Directorio) {
    $ruta = Join-Path $Directorio "$Nombre.exe"
    if (Test-Path $ruta) { return $ruta }
    throw "No se encontró $Nombre.exe en $Directorio"
  }
  $cmd = Get-Command "$Nombre.exe" -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidatos = Get-ChildItem 'C:\Program Files\MySQL\*\bin', 'C:\Program Files\MariaDB*\bin' -Filter "$Nombre.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending
  if ($candidatos) { return $candidatos[0].FullName }
  throw "No se encontró $Nombre.exe. Instale MySQL Client o indique -DirectorioMysql 'C:\Program Files\MySQL\MySQL Server 8.0\bin'."
}

# Archivo temporal de opciones para no exponer la contraseña en la línea de comandos ni en el listado de procesos.
function New-MysqlOptionsFile($Config) {
  $archivo = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "corrales-$([guid]::NewGuid()).cnf")
  $contenido = @(
    '[client]'
    "host=$($Config.DB_HOST)"
    "port=$($Config.DB_PORT)"
    "user=$($Config.DB_USER)"
    "password=$($Config.DB_PASSWORD)"
    'default-character-set=utf8mb4'
  ) -join "`n"
  [System.IO.File]::WriteAllText($archivo, $contenido, (New-Object System.Text.UTF8Encoding($false)))
  # Solo el usuario actual puede leerlo.
  $acl = Get-Acl $archivo
  $acl.SetAccessRuleProtection($true, $false)
  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($env:USERNAME, 'FullControl', 'Allow')))
  Set-Acl $archivo $acl
  return $archivo
}

function Write-Log([string]$Archivo, [string]$Mensaje) {
  $linea = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Mensaje"
  Write-Host $linea
  Add-Content -Path $Archivo -Value $linea -Encoding utf8
}

