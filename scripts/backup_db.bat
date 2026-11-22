@echo off
REM ==============================================================================
REM Script de Respaldo de Base de Datos TiDB Cloud (Windows)
REM ==============================================================================

setlocal enabledelayedexpansion

set DB_HOST=gateway01.us-west-2.prod.aws.tidbcloud.com
set DB_PORT=4000
set DB_USER=3BvLvtcr4gbhPpu.root
set DB_PASS=3UgQS14oy3ZEAYxV
set DB_NAME=transporteDb

REM Obtener fecha y hora en formato YYYYMMDD_HHMMSS
for /f "tokens=2 delims==" %%I in ('wmic os get localdatetime /value') do set dt=%%I
set TIMESTAMP=%dt:~0,4%%dt:~4,2%%dt:~6,2%_%dt:~8,2%%dt:~10,2%%dt:~12,2%
set BACKUP_FILE=backup_%DB_NAME%_%TIMESTAMP%.sql

echo ==========================================================
echo  Iniciando respaldo de TiDB Cloud: %DB_NAME%
echo  Host: %DB_HOST%:%DB_PORT%
echo  Destino: %BACKUP_FILE%
echo ==========================================================

REM Verificar si mysqldump existe en el PATH
where mysqldump >nul 2>nul
if %errorlevel% equ 0 (
    echo [1/2] Usando mysqldump local...
    mysqldump -h %DB_HOST% -P %DB_PORT% -u %DB_USER% -p%DB_PASS% --ssl-mode=REQUIRED --no-tablespaces --single-transaction %DB_NAME% > %BACKUP_FILE%
    goto VERIFY
)

REM Si no hay mysqldump, intentar con Docker Desktop
where docker >nul 2>nul
if %errorlevel% equ 0 (
    echo [2/2] mysqldump no encontrado en PATH. Usando contenedor Docker temporal...
    docker run --rm mysql:8.0 mysqldump -h %DB_HOST% -P %DB_PORT% -u %DB_USER% -p%DB_PASS% --ssl-mode=REQUIRED --no-tablespaces --single-transaction %DB_NAME% > %BACKUP_FILE%
    goto VERIFY
)

echo ERROR: No se encontro 'mysqldump' ni 'docker' en el sistema.
echo Instala MySQL Command Line Client o Docker Desktop para ejecutar este script.
pause
exit /b 1

:VERIFY
if exist %BACKUP_FILE% (
    echo ==========================================================
    echo  Respaldo completado con exito!
    echo  Archivo: %BACKUP_FILE%
    echo ==========================================================
) else (
    echo ERROR: No se pudo generar el archivo de respaldo.
)

pause

