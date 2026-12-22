#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/tpu"
src=$1
tag=$2
[[ $tag =~ ^deploy-[0-9]+-[0-9]+$ ]]
release="$PWD/releases/$tag"
test -s "$src/apps/backend/dist/main.js"
test -s "$src/apps/admin-backend/dist/main.js"
test "$(df -Pk . | awk 'NR==2 {print $4}')" -gt 3145728
mkdir -p releases backups
mkdir "$release"
cp -R "$src/." "$release/"
# Only the new package is mounted here. No production env or database.
sudo -n docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$release:/app" tpu-node:22 sh -ec '
  npm ci --ignore-scripts --no-audit --no-fund
  npm rebuild bcrypt
  npm run prisma:admin:generate
  node -e "require(\"bcrypt\"); require(\"@prisma/client\")"
'
override="$release/override.yaml"
cat > "$override" <<EOF
services:
  backend:
    volumes:
      - "$release:/app:ro"
      - "$PWD/runtime/apps/backend/uploads:/app/apps/backend/uploads"
  admin:
    volumes:
      - "$release:/app:ro"
EOF
dc() { sudo -n docker compose "$@"; }
candidate() { dc -f compose.yaml -f "$override" "$@"; }
candidate config --quiet
if [[ ${3:-} == --check ]]; then
  candidate run --rm --no-deps -T backend /app/node_modules/.bin/prisma migrate status </dev/null
  echo 'Staged; no migration or switch'
  exit 0
fi
backup="$PWD/backups/$tag.dump"
dc exec -T db pg_dump -U tpu -Fc tpu > "$backup"
dc exec -T db pg_restore --list < "$backup" >/dev/null
candidate run --rm --no-deps -T backend /app/node_modules/.bin/prisma migrate deploy </dev/null
if test -f compose.override.yaml; then
  cp compose.override.yaml "$release/previous.yaml"
else
  printf 'services: {}\n' > "$release/previous.yaml"
fi
restore() {
  trap - ERR
  echo "Restoring previous application. Database backup: $backup" >&2
  cp "$release/previous.yaml" compose.override.yaml
  dc up -d --force-recreate --no-deps backend admin
  exit 1
}
trap restore ERR
cp "$override" compose.override.yaml.next
mv compose.override.yaml.next compose.override.yaml
dc up -d --force-recreate --no-deps backend admin
for i in {1..30}; do
  if curl -fsS --max-time 4 http://127.0.0.1:3000/api/events | python3 -c 'import json,sys; assert isinstance(json.load(sys.stdin),list)' &&
     curl -fsS --max-time 4 http://127.0.0.1:3000/api/shop >/dev/null &&
     [[ $(curl -sS --max-time 4 -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/stats) == 401 ]]; then
    trap - ERR
    exit 0
  fi
  sleep 2
done
restore
