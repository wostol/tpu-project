#!/bin/bash
# I-008 (ТЗ RD.02.01): ежедневный бэкап PostgreSQL с хранением 30 дней.
#
# Установка (systemd — VM/WSL с systemd; см. DEPLOY.md §8):
#   sudo cp scripts/backup-db.service scripts/backup-db.timer /etc/systemd/system/
#   # путь к скрипту — абсолютный в .service (поправьте под себя)
#   sudo systemctl daemon-reload
#   sudo systemctl enable --now backup-db.timer
#
# Запуск вручную:
#   DATABASE_URL="postgresql://tpu:PASS@localhost:5432/tpu_prod" \
#     BACKUP_DIR=/var/backups/tpu ./scripts/backup-db.sh
#
# Переменные:
#   DATABASE_URL — строка подключения (обязательна)
#   BACKUP_DIR   — куда складывать (по умолчанию /var/backups/tpu)
#   RETAIN_DAYS  — сколько хранить (по умолчанию 30, ТЗ RD.02.01)

set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL не задана (postgresql://tpu:PASS@host:5432/tpu_prod)}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tpu}"
RETAIN_DAYS="${RETAIN_DAYS:-30}"

mkdir -p "$BACKUP_DIR"

DATE=$(date +%Y%m%d_%H%M%S)
FILE="$BACKUP_DIR/tpu_${DATE}.sql.gz"

# pg_dump через docker (контейнер postgres прод-стека), если локального
# pg_dump нет — самый частый случай на чистой VM.
if command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$DATABASE_URL" | gzip > "$FILE"
elif docker ps --format '{{.Names}}' | grep -q '^tpu-postgres-prod$'; then
  docker exec tpu-postgres-prod pg_dump -U tpu tpu_prod | gzip > "$FILE"
else
  echo "ОШИБКА: нет ни pg_dump, ни контейнера tpu-postgres-prod" >&2
  exit 1
fi

SIZE=$(du -h "$FILE" | cut -f1)
echo "✓ Бэкап создан: $FILE ($SIZE)"

# Ротация: старше RETAIN_DAYS дней — удалить (ТЗ: хранение 30 дней).
find "$BACKUP_DIR" -type f -name "tpu_*.sql.gz" -mtime "+${RETAIN_DAYS}" -delete
echo "✓ Ротация: файлы старше ${RETAIN_DAYS} дней удалены"

# Проверка целостности последнего бэкапа (gzip -t).
gzip -t "$FILE" && echo "✓ Целостность архива проверена"
