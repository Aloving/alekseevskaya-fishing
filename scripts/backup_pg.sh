#!/usr/bin/env bash
# Automated compressed PostgreSQL backup with retention pruning.
# Usage:
#   ./scripts/backup_pg.sh                     # uses docker compose service "postgres"
#   BACKUP_DIR=/var/backups/af RETENTION_DAYS=30 ./scripts/backup_pg.sh
#   DATABASE_URL=postgresql://... ./scripts/backup_pg.sh  # direct pg_dump without docker

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

BACKUP_DIR="${BACKUP_DIR:-${PROJECT_DIR}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_SERVICE="${COMPOSE_SERVICE:-postgres}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/alekseevskaya_fishing_${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

mkdir -p "${BACKUP_DIR}"
trap 'rm -f "${TMP_FILE}"' ERR

if [[ -n "${DATABASE_URL:-}" && "${USE_DOCKER_COMPOSE:-0}" != "1" ]]; then
  pg_dump --no-owner --no-acl "${DATABASE_URL}" | gzip -9 > "${TMP_FILE}"
else
  # Read POSTGRES_USER / POSTGRES_DB from .env if present (without executing arbitrary code)
  PG_USER="${POSTGRES_USER:-lemon}"
  PG_DB="${POSTGRES_DB:-alekseevskaya_fishing_db}"
  if [[ -f "${PROJECT_DIR}/.env" ]]; then
    env_user="$(grep -E '^POSTGRES_USER=' "${PROJECT_DIR}/.env" | tail -n1 | cut -d= -f2- | tr -d "\"'\r" || true)"
    env_db="$(grep -E '^POSTGRES_DB=' "${PROJECT_DIR}/.env" | tail -n1 | cut -d= -f2- | tr -d "\"'\r" || true)"
    [[ -n "${env_user}" ]] && PG_USER="${env_user}"
    [[ -n "${env_db}" ]] && PG_DB="${env_db}"
  fi
  (
    cd "${PROJECT_DIR}"
    docker compose exec -T "${COMPOSE_SERVICE}" \
      pg_dump --no-owner --no-acl -U "${PG_USER}" -d "${PG_DB}"
  ) | gzip -9 > "${TMP_FILE}"
fi

if [[ ! -s "${TMP_FILE}" ]]; then
  echo "[backup_pg] ERROR: dump is empty" >&2
  rm -f "${TMP_FILE}"
  exit 1
fi

mv "${TMP_FILE}" "${OUT_FILE}"
chmod 600 "${OUT_FILE}"

# Prune old backups
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'alekseevskaya_fishing_*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[backup_pg] OK: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
