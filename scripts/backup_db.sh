#!/usr/bin/env bash
# ==============================================================================
# Script de Respaldo de Base de Datos TiDB Cloud (Linux / VPS)
# ==============================================================================

set -euo pipefail

DB_HOST="gateway01.us-west-2.prod.aws.tidbcloud.com"
DB_PORT="4000"
DB_USER="3BvLvtcr4gbhPpu.root"
DB_PASS="3UgQS14oy3ZEAYxV"
DB_NAME="transporteDb"

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="backup_${DB_NAME}_${TIMESTAMP}.sql"

echo "=========================================================="
echo " Iniciando respaldo de TiDB Cloud: ${DB_NAME}"
echo " Host: ${DB_HOST}:${DB_PORT}"
echo " Destino: ${BACKUP_FILE}"
echo "=========================================================="

# 1. Intentar con mysqldump local si está instalado
if command -v mysqldump &>/dev/null; then
    echo "[1/3] Usando mysqldump local..."
    mysqldump \
        -h "${DB_HOST}" \
        -P "${DB_PORT}" \
        -u "${DB_USER}" \
        -p"${DB_PASS}" \
        --ssl-mode=REQUIRED \
        --no-tablespaces \
        --single-transaction \
        "${DB_NAME}" > "${BACKUP_FILE}"

# 2. Si no, intentar usando Docker (MySQL 8)
elif command -v docker &>/dev/null; then
    echo "[2/3] mysqldump no encontrado en el sistema. Usando contenedor Docker temporal..."
    docker run --rm \
        mysql:8.0 mysqldump \
        -h "${DB_HOST}" \
        -P "${DB_PORT}" \
        -u "${DB_USER}" \
        -p"${DB_PASS}" \
        --ssl-mode=REQUIRED \
        --no-tablespaces \
        --single-transaction \
        "${DB_NAME}" > "${BACKUP_FILE}"

# 3. Si no hay docker ni mysqldump, usar el script Java del proyecto
elif command -v java &>/dev/null; then
    echo "[3/3] Usando Java JDBC extractor..."
    java -cp ".:/home/tristanchyos/.m2/repository/com/mysql/mysql-connector-j/9.1.0/mysql-connector-j-9.1.0.jar:/tmp" /tmp/DbBackup.java || true
    if [ -f "transporteDb_backup.sql" ]; then
        cp "transporteDb_backup.sql" "${BACKUP_FILE}"
    fi
else
    echo "ERROR: Se requiere 'mysqldump', 'docker' o 'java' para generar el respaldo."
    exit 1
fi

if [ -s "${BACKUP_FILE}" ]; then
    SIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
    echo "=========================================================="
    echo " ¡Respaldo completado con éxito!"
    echo " Archivo: ${BACKUP_FILE} (${SIZE})"
    echo "=========================================================="
else
    echo "ERROR: El archivo de respaldo se creó vacío."
    exit 1
fi

