# @tpu/admin-backend

Административный бэкенд для **TPU Project** (ВКР — спортивные мероприятия университета).
Совместная разработка: [`wostol/tpu-project`](https://github.com/wostol/tpu-project) — пользовательская часть,
этот модуль — админка.

## Стек

Полностью повторяет стек `apps/backend/`:
- **NestJS 11** + TypeScript strict
- **Prisma 6.1** + PostgreSQL
- **@nestjs/swagger** → Swagger UI на `/api/docs`
- **@nestjs/jwt** + **passport-jwt** — httpOnly cookies `access_token` / `refresh_token`
- **bcrypt 5.1** (native)
- **Joi** — валидация env при старте
- **class-validator** + **class-transformer** — валидация DTO

## Как это работает

`apps/admin-backend/` — отдельный NestJS-сервис в общем монорепо `tpu-project`. Запускается на **порту 3001** (тогда как `apps/backend` — на 3000).

Два бэкенда **шарят одну БД** (через `DATABASE_URL`) и **одну Prisma-схему** (`prisma/schema.prisma`). JWT-секреты тоже одинаковые — поэтому токен, выпущенный user-бэком, валидируется и в admin-бэке (и наоборот).

Доступ в админку: `User.role === 'ADMIN'`. Все эндпоинты под `/api/*` защищены глобальным `JwtAuthGuard` + `RolesGuard` с `@Roles('ADMIN')`. Публичные только `/api/auth/test-login`, `/api/auth/refresh`, `/api/auth/logout`.

## Интеграция в монорепо

### 1. Скопируйте папку в `tpu-project/apps/admin-backend/`

```bash
cd ~/tpu-project
git clone https://github.com/wostol/tpu-project.git .
# скопируйте содержимое этой папки в apps/admin-backend/
```

### 2. Добавьте в корневой `package.json` (в `tpu-project/`):

```json
{
  "scripts": {
    "dev:admin": "npm --workspace apps/admin-backend run start:dev",
    "build:admin": "npm --workspace apps/admin-backend run build",
    "prisma:admin:generate": "npm --workspace apps/admin-backend run prisma:generate",
    "prisma:admin:seed": "npm --workspace apps/admin-backend run prisma:seed",
    "prisma:admin:studio": "npm --workspace apps/admin-backend run prisma:studio"
  }
}
```

### 3. Установите зависимости

```bash
npm install
# Workspaces автоматически подхватит apps/admin-backend/package.json
```

### 4. Настройте `.env`

```bash
cp apps/admin-backend/.env.example apps/admin-backend/.env
# Отредактируйте значения:
#   DATABASE_URL — должен совпадать с apps/backend/.env
#   JWT_ACCESS_SECRET / JWT_REFRESH_SECRET — должны совпадать с apps/backend/.env
#   PORT=3001 (отличается от apps/backend, который на 3000)
```

### 5. Сгенерируйте Prisma Client

```bash
npm run prisma:admin:generate
```

Если `apps/backend` уже применял миграции к этой БД — дополнительные миграции не нужны, схема уже есть.

### 6. Засидируйте админ-аккаунт (если ещё не делали)

```bash
npm run prisma:admin:seed
# Создаст admin@tpu.ru / admin12345 (role=ADMIN) + 6 уровней Lion
```

### 7. Запустите

```bash
npm run dev:admin
# → http://localhost:3001
# → Swagger UI: http://localhost:3001/api/docs
```

## Структура

```
apps/admin-backend/
├── prisma/
│   ├── schema.prisma       # копия apps/backend/prisma/schema.prisma
│   └── seed.ts             # сидит admin@tpu.ru + уровни Lion
├── src/
│   ├── main.ts             # bootstrap, prefix /api, ValidationPipe, Swagger
│   ├── app.module.ts       # импорт всех модулей + глобальные APP_GUARD
│   ├── config/
│   │   ├── config.module.ts
│   │   ├── configuration.ts   # IAppConfig, типизированный доступ
│   │   └── env.validation.ts  # Joi-схема
│   ├── prisma/
│   │   ├── prisma.module.ts   # @Global
│   │   └── prisma.service.ts  # PrismaClient + OnModuleInit/Destroy
│   ├── common/
│   │   ├── decorators/        # @Public, @Roles, @CurrentUser
│   │   ├── guards/            # JwtAuthGuard (с @Public), RolesGuard
│   │   ├── filters/           # HttpExceptionFilter
│   │   └── interfaces/        # AuthUser, UserRole
│   ├── auth/
│   │   ├── auth.module.ts
│   │   ├── auth.controller.ts # POST /test-login, /login (TPU OAuth), /refresh, /logout; GET /me
│   │   ├── auth.service.ts    # bcrypt + JWT + TPU OAuth login (с проверкой ADMIN_EMAILS)
│   │   ├── tpu-oauth.service.ts # обмен code→token, GET user-info/study-info с apiKey header
│   │   ├── strategies/jwt.strategy.ts
│   │   └── dto/                # test-login.dto, tpu-login.dto
│   ├── users/
│   │   ├── users.controller.ts    # CRUD + POST /:id/points
│   │   ├── users.service.ts
│   │   └── dto/                   # create-user, update-user, adjust-points
│   ├── events/
│   │   ├── events.controller.ts   # CRUD + publish/unpublish + registrations + attendance
│   │   ├── events.service.ts
│   │   └── dto/                   # create-event, update-event, mark-attendance
│   ├── shop/
│   │   ├── shop-items.controller.ts   # CRUD /shop-items
│   │   ├── shop-items.service.ts
│   │   ├── orders.controller.ts       # /orders (GET, PATCH, DELETE)
│   │   ├── orders.service.ts
│   │   └── dto/                       # create/update shop-item, update-order
│   ├── levels/
│   │   ├── levels.controller.ts       # CRUD /levels
│   │   ├── levels.service.ts
│   │   └── dto/                       # create-level, update-level
│   └── analytics/
│       ├── analytics.controller.ts    # /stats, /stats/users, /stats/events, /stats/recent
│       └── analytics.service.ts
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── nest-cli.json
├── .env.example
├── .gitignore
└── README.md
```

## Endpoints

Все под префиксом `/api/`. Все требуют JWT + `role=ADMIN`, кроме явно помеченных `@Public()`.

### Auth

| Method | Path                | Auth   | Описание                              |
| ------ | ------------------- | ------ | ------------------------------------- |
| POST   | `/api/auth/test-login` | @Public | Вход (email + password), только для ADMIN. Для dev без TPU OAuth |
| POST   | `/api/auth/login`      | @Public | Вход через TPU OAuth (PKCE code flow). Для prod |
| POST   | `/api/auth/refresh`    | @Public | Обновить access-токен                 |
| POST   | `/api/auth/logout`     | @Public | Очистить cookies                      |
| GET    | `/api/auth/me`         | ADMIN  | Текущий админ                         |

#### TPU OAuth flow (POST /api/auth/login)

Фронтенд инициирует PKCE-флоу, получает `code` от TPU после редиректа с authorize-страницы, и отправляет его на бэкенд:

```json
{
  "code": "<authorization_code от TPU>",
  "codeVerifier": "<PKCE verifier, сгенерированный фронтендом>"
}
```

Бэкенд делает:
1. POST на TPU token endpoint (`${TPU_OAUTH_BASE_URL}${TPU_TOKEN_PATH}`) с `{grant_type=authorization_code, client_id, client_secret, code, redirect_uri, code_verifier}` → получает `{access_token, token_type}`
2. GET TPU user-info + study-info (с заголовками `Authorization: Bearer <token>` + `apiKey: <TPU_API_KEY>`)
3. Проверяет, что `email` пользователя есть в `ADMIN_EMAILS`. Если нет — **403 Forbidden**
4. Create-or-update User в БД с `role=ADMIN`
5. Выпускает JWT access + refresh, ставит httpOnly cookies `access_token` + `refresh_token`

Если `TPU_CLIENT_ID` / `TPU_CLIENT_SECRET` / `TPU_API_KEY` пустые в `.env` → **503 Service Unavailable** с подсказкой использовать `/api/auth/test-login` для dev.

### Users

| Method | Path                       | Описание                                |
| ------ | -------------------------- | --------------------------------------- |
| GET    | `/api/users`               | Список всех пользователей               |
| GET    | `/api/users/:id`           | Один пользователь                       |
| POST   | `/api/users`               | Создать (хеширует пароль через bcrypt)  |
| PATCH  | `/api/users/:id`           | Обновить (role, points, и т.д.)         |
| DELETE | `/api/users/:id`           | Удалить                                 |
| POST   | `/api/users/:id/points`    | Начислить/списать баллы `{delta, reason}` |

### Events

| Method | Path                             | Описание                                |
| ------ | -------------------------------- | --------------------------------------- |
| GET    | `/api/events`                    | Список (с count регистраций)            |
| GET    | `/api/events/:id`                | Детали по id (число)                    |
| POST   | `/api/events`                    | Создать                                 |
| PATCH  | `/api/events/:id`                | Обновить                                |
| DELETE | `/api/events/:id`                | Удалить                                 |
| POST   | `/api/events/:id/publish`        | `status=published`                      |
| POST   | `/api/events/:id/unpublish`      | `status=draft`                          |
| GET    | `/api/events/:id/persons`        | Список участников → `{success, count, persons}` |
| POST   | `/api/events/:id/persons`        | Начислить баллы `{userIds: [1,2,3]}` → `{success, message, results}` |

### Shop

| Method | Path                       | Описание                                |
| ------ | -------------------------- | --------------------------------------- |
| GET    | `/api/shop-items`          | Список товаров                          |
| GET    | `/api/shop-items/:id`      | Товар по id                             |
| POST   | `/api/shop-items`          | Создать                                 |
| PATCH  | `/api/shop-items/:id`      | Обновить                                |
| DELETE | `/api/shop-items/:id`      | Удалить                                 |
| GET    | `/api/orders`              | Список заказов (с user + items)         |
| GET    | `/api/orders/:id`          | Заказ по id                             |
| PATCH  | `/api/orders/:id`          | Обновить статус                         |
| DELETE | `/api/orders/:id`          | Удалить                                 |

### Levels

| Method | Path                  | Описание                                |
| ------ | --------------------- | --------------------------------------- |
| GET    | `/api/levels`         | Список (сортировка по minPoints)        |
| GET    | `/api/levels/:id`     | Один уровень                            |
| POST   | `/api/levels`         | Создать (проверка уникальности minPoints) |
| PATCH  | `/api/levels/:id`     | Обновить                                |
| DELETE | `/api/levels/:id`     | Удалить                                 |

### Analytics

| Method | Path                          | Описание                                |
| ------ | ----------------------------- | --------------------------------------- |
| GET    | `/api/stats`                  | Сводка: totals + распределения          |
| GET    | `/api/stats/users?limit=10`   | Топ-N пользователей по баллам           |
| GET    | `/api/stats/events`           | Мероприятия с count регистраций         |
| GET    | `/api/stats/recent?days=7`    | Активность за последние N дней          |

## Swagger

После запуска: **http://localhost:3001/api/docs**

В Swagger UI нажмите **Authorize** → вставьте access_token из cookie (или залогиньтесь через `/api/auth/test-login` и Swagger подхватит cookie автоматически благодаря `persistAuthorization: true`).

## Синхронизация схемы с apps/backend

`prisma/schema.prisma` — это копия `apps/backend/prisma/schema.prisma`. Когда wostol обновляет схему:

1. Скопируйте новую `apps/backend/prisma/schema.prisma` → `apps/admin-backend/prisma/schema.prisma`
2. В обоих workspace запустите `prisma generate`
3. Миграции применяйте только из `apps/backend` (`npm run prisma:migrate`) — admin-backend не должен создавать миграции, чтобы не было конфликтов

Альтернатива (advanced): в `apps/admin-backend/package.json` укажите путь к общей схеме:
```json
"prisma": {
  "schema": "../backend/prisma/schema.prisma"
}
```
Тогда дублировать файл не нужно.

## Отличия от apps/backend

| Аспект                | apps/backend (wostol)         | apps/admin-backend (этот)            |
| --------------------- | ----------------------------- | ------------------------------------ |
| Port                  | 3000                          | 3001                                 |
| Auth entry            | `/test-login` (любой юзер)    | `/test-login` (только role=ADMIN)    |
| Регистрация на events | есть (`POST /api/events/:id/register`) | нет (только просмотр регистраций) |
| Профиль               | `GET /api/user/me`            | `GET /api/auth/me`                   |
| Notifications         | есть                          | нет (админу не нужны)               |
| Analytics             | нет                           | есть (`/api/stats/*`)               |
| Создание users        | нет (через TPU OAuth)         | есть (`POST /api/users`)            |

## Лицензия

ISC — см. `package.json`.
