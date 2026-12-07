# DEPLOY.md — запуск проекта на VM или WSL с доступом из интернета

Пошаговый гайд для прод-стека Фазы 3 (Redis, BullMQ, MinIO, мониторинг).
Стек целиком поднимается одной командой `docker compose up -d --build`.

## 0. Что поднимается

| Сервис | Контейнер | Порт наружу | Зачем |
|---|---|---|---|
| frontend (nginx) | tpu-frontend | **80** | SPA + реверс-прокси `/api`, `/uploads` → backend |
| backend (NestJS) | tpu-backend | — (только внутри docker-сети) | API |
| postgres | tpu-postgres-prod | — | БД |
| redis | tpu-redis-prod | — | кеш/сессии/очереди (I-001/I-002) |
| minio | tpu-minio-prod | **9000** | S3-хранилище картинок (I-003) |
| prometheus | tpu-prometheus-prod | — | сбор метрик (I-007) |
| grafana | tpu-grafana-prod | **3001** | дашборды (I-007) |

Всё остальное (БД, Redis, бэкенд) наружу не торчит — доступ только
через nginx (I-010: минимизация открытых портов).

## 1. Подготовка машины

### VM (Ubuntu 22.04/24.04)

```bash
# Docker + compose-плагин
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # перелогиньтесь после

# узнаём адрес сервера — он понадобится в §3
curl -4 ifconfig.me || ip addr show | grep 'inet '
```

Облачные VM (Яндекс.Облако/Selectel/Timeweb/…): откройте в их
файрволе (security group) порты **22, 80** (и 9000, 3001 — опционально,
для картинок и Grafana).

### WSL2 (Windows 10/11)

```powershell
# в PowerShell (админ):
wsl --install -d Ubuntu-22.04
```

```bash
# внутри WSL: тот же Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # перелогиньтесь
```

> Доступ из интернета к WSL — через порт-проброс Windows, см. §6.

## 2. Код и переменные окружения

```bash
git clone -b fix-archecture https://github.com/wostol/tpu-project.git
cd tpu-project

cp .env.production.example .env.production
nano .env.production        # заполняем §3
```

## 3. СЕКРЕТЫ: убираем localhost, ставим адрес сервера

> **Это главное.** В OAuth redirect_uri жёстко сверяется с тем, что
> зарегистрировано у ТПУ, поэтому `http://localhost:5173/...` в проде
> работать не будет никогда.

Пусть `SERVER` — ваш адрес: `http://193.168.1.50` (VM) или
`http://12.34.56.78` (WSL-проброс из §6), либо домен `https://tpu.example.ru`.

В `.env.production`:

| Переменная | dev (localhost) | прод (замена) |
|---|---|---|
| `TPU_OAUTH_REDIRECT_URI` | `http://localhost:5173/auth/callback` | `http://SERVER/auth/callback` |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:5174` | `http://SERVER` (один origin — nginx) |
| `S3_PUBLIC_URL` | `http://localhost:9000/tpu-shop` | `http://SERVER:9000/tpu-shop` |
| `COOKIE_SECURE` | `false` | `false` для http, **`true` только с HTTPS-доменом** |
| `COOKIE_SAMESITE` | `lax` | `lax` (фронт и API на одном origin) |
| `DATABASE_URL` | `postgresql://dev:dev@localhost:5432/tpu_dev` | подставится compose-ом автоматически |
| `REDIS_URL` | `redis://localhost:6379` | подставится compose-ом автоматически |

Пароли/ключи (сгенерируйте, не оставляйте дефолтные):

```bash
openssl rand -hex 32   # → POSTGRES_PASSWORD
openssl rand -hex 32   # → JWT_ACCESS_SECRET
openssl rand -hex 32   # → JWT_REFRESH_SECRET
openssl rand -hex 16   # → MINIO_ROOT_PASSWORD
openssl rand -hex 16   # → GRAFANA_ADMIN_PASSWORD
```

Фронтенд тоже знает про redirect: `docker-compose.prod.yml` передаёт
`VITE_TPU_OAUTH_REDIRECT_URI=${TPU_OAUTH_REDIRECT_URI}` в сборку. Фронт
берёт его из env, а если пусто — сам строит из `window.location.origin`
(как раз `http://SERVER`). Главное — чтобы фронт и бэк собирали
**одинаковый** redirect_uri.

## 4. Регистрация приложения у ТПУ

1. Зайти на `https://api.tpu.ru/dashboard` (по данным вашего ВКР).
2. Создать/поправить приложение:
   - **Redirect URI:** `http://SERVER/auth/callback` — точно тот же,
     что в `.env.production`;
   - выданные `client_id` / `client_secret` (и app key, если есть) —
     в `TPU_OAUTH_CLIENT_ID` / `TPU_OAUTH_CLIENT_SECRET` / `TPU_API_KEY`.
3. ТПУ обычно требует явный домен/IP без порта и http/https — если
   зарегистрировать IP нельзя, понадобится домен (§7) — дешёвый
   `.ru`/`.tpu.ru`-поддомен достаточно.

## 5. Запуск (одинаково для VM и WSL)

```bash
# из корня репозитория
docker compose --env-file .env.production \
  -f docker/docker-compose.prod.yml up -d --build

# первый запуск: миграции прошли, засеедировать демо-данные
SEED_ON_START=true docker compose --env-file .env.production \
  -f docker/docker-compose.prod.yml up -d backend

# проверить
curl http://SERVER/api/events          # JSON со списком мероприятий
curl http://SERVER/api/metrics         # Prometheus-метрики (nginx закрыл снаружи? проверим §9)
docker compose -f docker/docker-compose.prod.yml ps
docker logs -f tpu-backend             # «✓ Connected to database», очереди, порт
```

Сайт: `http://SERVER` (порт 80). Grafana: `http://SERVER:3001`.
MinIO-консоль: `http://SERVER:9001` — только с самого сервера
(`ssh -L 9001:localhost:9001 user@SERVER`, потом `localhost:9001`).

Ручное сидирование повторно:
```bash
docker exec -it tpu-backend npx prisma db seed
```

## 6. Специфика WSL: доступ из интернета

WSL2 — отдельная виртуалка с внутренним IP. Проброс портов из Windows:

```powershell
# PowerShell (админ) — узнайте IP WSL:
wsl hostname -I
# например 172.20.5.77

# проброс 80 → WSL (добавьте 9000/3001 при необходимости):
netsh interface portproxy add v4tov4 listenport=80 connectaddress=172.20.5.77 connectport=80
netsh interface portproxy add v4tov4 listenport=9000 connectaddress=172.20.5.77 connectport=9000
netsh interface portproxy add v4tov4 listenport=3001 connectaddress=172.20.5.77 connectport=3001

# открыть порты в файрволе Windows:
netsh advfirewall firewall add rule name="TPU site" dir=in action=allow protocol=TCP localport=80
netsh advfirewall firewall add rule name="TPU minio" dir=in action=allow protocol=TCP localport=9000
netsh advfirewall firewall add rule name="TPU grafana" dir=in action=allow protocol=TCP localport=3001
```

Важно:
- IP WSL меняется после перезагрузки Windows — обновляйте portproxy
  (или задайте статический IP в `%USERPROFILE%\.wslconfig`);
- для доступа из интернета пробросьте порт 80 на роутере (NAT/Virtual
  server) на этот ПК и используйте внешний IP/домен из §3;
- если у роутера «белый» IP нет — варианты: домен+туннель
  (Cloudflare Tunnel) или аренда дешёвой VM.

После перезагрузки WSL проверьте, что docker-стек поднялся:
`wsl docker compose -f docker/docker-compose.prod.yml up -d`.

## 7. Домен + HTTPS (опционально, но рекомендую)

TPU-презентация с `http://193.x.x.x` работает; для «взрослого» вида:

```bash
sudo apt install certbot
sudo certbot certonly --standalone -d tpu.example.ru
```

Затем в `docker/nginx.conf` добавить 443-server с сертификатами, в
`.env.production` переключить `COOKIE_SECURE=true`,
`CORS_ORIGIN=https://tpu.example.ru`,
`TPU_OAUTH_REDIRECT_URI=https://tpu.example.ru/auth/callback` (и
перерегистрировать redirect у ТПУ!). certbot renew обновляет
сертификат; смонтировать том с `/etc/letsencrypt` в nginx-контейнер.

## 8. Бэкапы БД (I-008)

```bash
sudo cp scripts/backup-db.service scripts/backup-db.timer /etc/systemd/system/
# в .service поправить: путь к scripts/backup-db.sh, DATABASE_URL, User=
sudo systemctl daemon-reload
sudo systemctl enable --now backup-db.timer

systemctl list-timers backup-db.timer    # следующий запуск 03:00
ls /var/backups/tpu/                      # tpu_YYYYMMDD_HHMMSS.sql.gz
```

Хранение — 30 дней (ТЗ RD.02.01), ротация встроена в скрипт.
Восстановление:
```bash
gunzip -c /var/backups/tpu/tpu_...sql.gz | \
  docker exec -i tpu-postgres-prod psql -U tpu tpu_prod
```

## 9. Безопасность (I-010)

Порты — только нужные:
```bash
sudo ufw default deny incoming
sudo ufw allow 22/tcp      # SSH (лучше с ключами, пароль off)
sudo ufw allow 80/tcp      # сайт
sudo ufw allow 9000/tcp    # MinIO публичные картинки (или за nginx)
sudo ufw allow 3001/tcp    # Grafana — лучше только с вашего IP:
# sudo ufw allow from YOUR_HOME_IP to any port 3001
sudo ufw enable
```

- `/api/metrics` снаружи закрыт в `docker/nginx.conf` (allow только
  внутренние сети + localhost);
- Grafana — смени пароль при первом входе (`GRAFANA_ADMIN_PASSWORD`);
- fail2ban на VM:
  ```bash
  sudo apt install fail2ban
  # /etc/fail2ban/jail.local: [sshd] enabled=true; [nginx-limit-req] …
  sudo systemctl enable --now fail2ban
  ```
- SSH по ключу: `sudo nano /etc/ssh/sshd_config` → `PasswordAuthentication no`.

## 10. Обновление и откат

```bash
git pull
docker compose --env-file .env.production \
  -f docker/docker-compose.prod.yml up -d --build backend frontend
# миграции применяются автоматически при старте (prisma migrate deploy)

# откат кода:
git checkout <предыдущий тег>
docker compose ... up -d --build
# откат БД: восстановить бэкап §8
```

## 11. Диагностика

| Симптом | Где смотреть |
|---|---|
| Сайт не открывается | `docker ps`, `docker logs tpu-frontend`, ufw/проброс портов |
| 502 от nginx | `docker logs tpu-backend` — бэкенд упал/не стартовал |
| «Authentication failed» при TPU-логине | redirect_uri в .env ≠ зарегистрированному у ТПУ (§3–§4) |
| Картинки не грузятся | S3_PUBLIC_URL неверный; MinIO порт закрыт |
| Grafana пустая | `docker logs tpu-prometheus-prod`; targets в http://SERVER:9090 → нужно пробросить 9090 или смотреть с сервера |
| Очереди не работают | REDIS_URL подставлен compose-ом; `docker logs tpu-backend` → «Очереди запущены» |
