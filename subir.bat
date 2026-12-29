@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ============================================
echo   SUBIR CAMBIOS A GITHUB (origin/master)
echo ============================================
echo.

set "EXCEL="
set CANT=0
for %%f in (CIERRE-DIARIO-Drive-*.xlsx) do (
  if exist "%%f" (
    set /a CANT+=1
    set "EXCEL=%%f"
  )
)

if !CANT! EQU 0 (
  echo No esta el Excel del cierre diario.
  echo Debe llamarse CIERRE-DIARIO-Drive-fecha.xlsx y estar en esta carpeta.
  echo.
  pause
  exit /b 1
)
if !CANT! GTR 1 (
  echo Hay varios Excel CIERRE-DIARIO-Drive-*.xlsx.
  echo Deje solo el del cierre diario que se va a importar en el servidor.
  echo.
  pause
  exit /b 1
)

echo Excel del cierre diario: !EXCEL!
echo.

git status --short
echo.

git add -f -- "!EXCEL!"
if errorlevel 1 goto :error

git add -A
if errorlevel 1 goto :error

git diff --cached --quiet
if not errorlevel 1 goto :subir

echo Mensaje del commit. Enter para usar uno automatico.
set /p MSG=
if "!MSG!"=="" set "MSG=Actualizacion %DATE% %TIME:~0,5%"

echo.
echo Creando commit...
git commit -m "!MSG!"
if errorlevel 1 goto :error

:subir
echo.
echo Subiendo a GitHub...
git push origin master
if errorlevel 1 goto :error

echo.
echo Listo. El Excel quedo en GitHub para importarlo en el servidor.
echo En el servidor ejecute traer.bat y luego importelo desde Importar Excel.
echo.
pause
exit /b 0

:error
echo.
echo Ocurrio un error. Revisa el mensaje anterior.
echo.
pause
exit /b 1
