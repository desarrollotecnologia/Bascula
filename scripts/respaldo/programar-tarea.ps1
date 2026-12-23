<#
.SYNOPSIS
  Registra en el Programador de tareas de Windows el respaldo diario automático.

.DESCRIPTION
  Ejecutar en PowerShell como administrador en el servidor donde corre la base de datos.
  La tarea se ejecuta con la cuenta SYSTEM aunque nadie haya iniciado sesión.

.EXAMPLE
  .\programar-tarea.ps1 -Hora '23:00' -Destino 'D:\Respaldos\Corrales' -DiasRetencion 30
#>
param(
  [string]$Hora = '23:00',
  [string]$Destino = 'C:\Respaldos\Corrales',
  [int]$DiasRetencion = 30,
  [string]$NombreTarea = 'Colbeef - Respaldo Báscula y Corrales',
  [string]$DirectorioMysql = ''
)

$ErrorActionPreference = 'Stop'
$script = (Resolve-Path (Join-Path $PSScriptRoot 'respaldar.ps1')).Path
$argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Destino `"$Destino`" -DiasRetencion $DiasRetencion"
if ($DirectorioMysql) { $argumentos += " -DirectorioMysql `"$DirectorioMysql`"" }

$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentos -WorkingDirectory $PSScriptRoot
$disparador = New-ScheduledTaskTrigger -Daily -At $Hora
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 15)

Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparador -Principal $principal -Settings $ajustes -Force | Out-Null
Write-Host "Tarea '$NombreTarea' registrada: todos los días a las $Hora, destino $Destino, retención $DiasRetencion días." -ForegroundColor Green
Write-Host "Para probarla ahora: Start-ScheduledTask -TaskName '$NombreTarea'"

