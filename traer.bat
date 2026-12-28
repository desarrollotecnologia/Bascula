@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   TRAER CAMBIOS DE GITHUB (origin/master)
echo ============================================
echo.

git pull origin master
if errorlevel 1 (
  echo.
  echo No se pudieron traer los cambios. Si tienes cambios locales sin guardar,
  echo subelos primero con subir.bat o revisa el conflicto.
  echo.
  pause
  exit /b 1
)

echo.
echo Listo. Repositorio actualizado.
echo.
pause
exit /b 0
