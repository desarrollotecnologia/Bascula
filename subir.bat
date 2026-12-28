@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   SUBIR CAMBIOS A GITHUB (origin/master)
echo ============================================
echo.

git status --short
echo.

for /f "delims=" %%i in ('git status --porcelain') do set HAY_CAMBIOS=1

if not defined HAY_CAMBIOS (
  echo No hay archivos modificados para confirmar.
  echo Verificando si hay commits pendientes por subir...
  echo.
  git push origin master
  echo.
  pause
  exit /b %errorlevel%
)

set /p MSG=Mensaje del commit (Enter para mensaje automatico): 
if "%MSG%"=="" set MSG=Actualizacion %DATE% %TIME:~0,5%

echo.
echo Agregando cambios...
git add -A
if errorlevel 1 goto :error

echo Creando commit...
git commit -m "%MSG%"
if errorlevel 1 goto :error

echo Subiendo a GitHub...
git push origin master
if errorlevel 1 goto :error

echo.
echo Listo. Cambios subidos correctamente.
echo.
pause
exit /b 0

:error
echo.
echo Ocurrio un error. Revisa el mensaje anterior.
echo.
pause
exit /b 1
