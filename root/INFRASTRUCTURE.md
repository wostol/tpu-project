# INFRASTRUCTURE.md — «почва» Фазы 3 (инфраструктура бэкенда)

Этот документ — карта инфраструктурной подготовки (Фаза 3 дорожной
карты: Redis, BullMQ, S3, мониторинг, тесты, CI). **Всё уже в коде и
работает в «деградированном» режиме** — без Docker/Redis приложение
стартует и ведёт себя как раньше. Включение каждого блока — 1–2
переменные в `.env`, без правок кода.

## Как это устроено (главный принцип)

Каждый модуль следует шаблону **fallback-деградации**:

```
env задан  → полноценный режим (Redis / MinIO / воркеры)
env пуст   → in-memory / локальные файлы / no-op, приложение живое
```

Это позволяет разрабатывать без Docker (как сейчас) и включать
инфраструктуру по мере готовности — ровно то, что нужно до перехода
на чистую архитектуру.

## I-001 — Redis: кеш + сессии + rate limiting

| Что | Файл |
|---|---|
| Модуль + клиент (null без REDIS_URL) | `src/infrastructure/cache/redis.module.ts` (+ `redis.tokens.ts`) |
| Кеш get/set/del/wrap с TTL | `src/infrastructure/cache/redis-cache.service.ts` |
| Кеширование GET-ответов | `src/infrastructure/cache/http-cache.interceptor.ts` |
| Чёрный список токенов (logout) | `src/infrastructure/cache/token-blacklist.service.ts` |

Готово:
- **logout реально отзывает access-токен** (раньше JWT жил до exp):
  `auth.controller.ts` пишет в blacklist, `jwt.strategy.ts` проверяет;
- кеш-интерцептор **готов к включению одной строкой**:
  `@UseInterceptors(HttpCacheInterceptor)` на контроллере — кеширует
  анонимные GET (авторизованные ответы персональные — их не склеиваем).

Включение:
```bash
docker compose -f docker/docker-compose.dev.yml up -d redis
# apps/backend/.env: REDIS_URL=redis://localhost:6379
```

Что осталось на Фазу 3 (когда перейдёте на чистую архитектуру):
- повесить интерцептор на `events`/`levels`/`shop` + инвалидация
  (`cache.delByPrefix('http:GET:/api/events')` в use cases);
- rate limiting через ThrottlerStorageRedis (сейчас in-memory
  ThrottlerGuard).

## I-002 — BullMQ: асинхронные задачи

| Что | Файл |
|---|---|
| Имена очередей + контракты джоб | `src/infrastructure/queue/queue.constants.ts` |
| API постановки задач (producer) | `src/infrastructure/queue/queue.service.ts` |
| Воркеры + cron-регистрация | `src/infrastructure/queue/queue.workers.ts` |
| Обработчики | `notifications.processor.ts`, `exports.processor.ts`, `scheduled-jobs.processor.ts` |

Очереди: `notifications` (in-app/email), `exports` (Excel-отчёты),
`scheduled-jobs` (cron: авто-завершение заказов раз в 10 мин,
напоминания о мероприятиях в 09:00).

Включение: тот же `REDIS_URL`. До него `QueueService.enqueue*` пишет
warning и не падает; in-process `OrderCompletionScheduler` продолжает
работать (заменяется воркером при Redis).

Осталось: заменить прямую запись уведомлений в `NotificationHandler`
на `queue.sendNotification(...)` и синхронный экспорт в
`ReportsController` на `queue.generateExport(...)` — по одной строке
(примеры в докблоках сервисов).

## I-003 — S3/MinIO для изображений

| Что | Файл |
|---|---|
| Порт хранилища (DI) | `src/infrastructure/storage/storage.port.ts` |
| Локальная реализация (сейчас) | `src/infrastructure/storage/local-storage.service.ts` |
| S3/MinIO реализация | `src/infrastructure/storage/s3-storage.service.ts` |

Включение:
```bash
docker compose -f docker/docker-compose.dev.yml up -d minio minio-init
# .env: S3_ENABLED=true, S3_ENDPOINT=http://localhost:9000,
#       S3_PUBLIC_URL=http://localhost:9000/tpu-shop (+ключи)
```

Осталось: эндпоинт загрузки картинок товара ( multer +
`FileInterceptor`, пример в `storage.module.ts`) — пока товары
создаются с готовыми URL из сида.

## I-004 — Тесты

| Что | Файл |
|---|---|
| Jest-конфиг unit | `apps/backend/jest.config.ts` |
| Unit-тесты ScoringService (20 кейсов) | `src/domain/scoring/scoring.service.spec.ts` |
| E2E-конфиг + env-заглушки | `test/jest-e2e.config.ts`, `test/setup-env.ts` |
| E2E-скелет (boot, 401, /metrics) | `test/app.e2e-spec.ts` |

Запуск: `npm run test:backend` / `npm run test:backend:e2e` (из корня).

Осталось: тесты `LevelUpHandler`, `OrderAggregate.transitionTo`,
`EventsService.registerUser`, полный интеграционный flow — по образцу
скелета (mock PrismaService или test-БД из CI-сервисов).

## I-005 — CI/CD

`.github/workflows/ci.yml`: backend (postgres+redis services, prisma
generate, unit, e2e, build) + frontend (build). Шаг lint закомментирован
до появления eslint-конфига.

## I-006 — Нагрузочное тестирование k6

`tests/load/k6-event-list.js`: лестница 25→250 VU (~500 RPS), пороги
p95<200ms и error rate<1%, проверка заголовка X-Cache (I-001).
Запуск: `k6 run tests/load/k6-event-list.js`.

## I-007 — Мониторинг Prometheus + Grafana

| Что | Файл |
|---|---|
| Метрики + сборщики | `src/infrastructure/metrics/metrics.service.ts` |
| Глобальный interceptor (count/latency) | `src/infrastructure/metrics/metrics.interceptor.ts` |
| Эндпоинт | `src/infrastructure/metrics/metrics.controller.ts` → GET /api/metrics |
| Prometheus (dev) | `docker/monitoring/prometheus.yml` |
| Prometheus (prod) | `docker/monitoring/prometheus.prod.yml` |
| Grafana provisioning + дашборд | `docker/monitoring/grafana/…` |

Метрики: http_requests_total / duration (по роутам с нормализацией
`:id`), глубина очередей, режим кеша/хранилища, process-метрики
prom-client. `/api/metrics` публичный токен-инфо, но в проде прикрыт
nginx'ом (только внутренние сети).

Включение: `docker compose -f docker/docker-compose.dev.yml up -d prometheus grafana`
→ Grafana http://localhost:3001 (admin/admin), дашборд
«TPU Backend — Обзор» подгружается автоматически.

## I-008 — Backup БД

`scripts/backup-db.sh` (pg_dump | gzip, ротация 30 дней, проверка
gzip -t; умеет дампить через docker-контейнер) + `scripts/backup-db.{service,timer}`
(systemd, ежедневно 03:00). Установка — DEPLOY.md §8.

## I-009 — WebSocket (вне скоупа этой «почвы»)

План: `NotificationsGateway` (socket.io) + push из
`NotificationHandler`. Frontend: подписка на `notification:new`.
Инфраструктурного кода пока нет — очередь notifications уже готова
принять эту доставку.

## I-010 — Fail2ban + ограничение портов

Применяется на уровне деплоя (DEPLOY.md §9): ufw (22/80/9000/3001),
`/api/metrics` за nginx allow-list, БД/Redis/бэкенд не торчат наружу
(внутренняя docker-сеть), fail2ban на SSH. В compose-прод это уже
соблюдено: только frontend:80, minio:9000 и grafana:3001 наружу.

## Переменные окружения — сводка

Новые (все опциональные, дефолты — «выключено»):
`REDIS_URL`, `CACHE_ENABLED`, `CACHE_DEFAULT_TTL_SEC`, `S3_ENABLED`,
`S3_ENDPOINT`, `S3_PUBLIC_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`,
`S3_BUCKET`, `S3_REGION` — см. `apps/backend/.env.example` (раздел
«Фаза 3»). Прод: `.env.production.example` в корне.

## Как развернуть на сервере

Полный пошаговый гайд (VM/WSL + redirect_uri чек-лист + SSL +
бэкапы + безопасность): **DEPLOY.md**.
