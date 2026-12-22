# Siblions · API и эксплуатация

Справочник двух NestJS-приложений на общей PostgreSQL. В нём 117 пар «метод + маршрут», сверенных с журналом регистрации маршрутов на сервере. Три маршрута закрыты внешним Nginx. Дата сверки — 22 декабря 2026 года.

[Подключение](#connect) · [Примеры](#examples) · [Пользовательский API](#user-api) · [Административный API](#admin-api) · [Демоданные](#demo) · [CI/CD](#delivery)

<a id="connect"></a>
## Куда отправлять запросы

| Клиент | Базовый URL | Что обслуживает запрос |
|---|---|---|
| Пользовательский сайт | `https://153.51.167.171/api` | backend, внутренний порт 3000 |
| Админка напрямую | `https://153.51.167.171/admin-api` | admin-backend, внутренний порт 3001 |
| [Опубликованная админка](https://153.51.178.217/siblions/) | `https://153.51.178.217/api` | Nginx первой ВМ → /admin-api/ второй ВМ |
| [Локальная админка](https://localhost:5173/siblions/) | `https://localhost:5173/api` | Vite → /admin-api/ второй ВМ |

В таблицах ниже приведены **прямые пути второй ВМ**. В коде Siblions замени начальный `/admin-api` на `/api` и обращайся к своему origin. Префикс `/siblions/` относится только к странице. Например, `GET /api/users` на первой ВМ возвращает список пользователей администратору. Такой же путь на второй ВМ проверяет вход текущего пользователя. Административные маршруты внутри пользовательского приложения, например `/api/admin/news`, требуют сессии именно пользовательского приложения.

### Авторизация и форматы

1. Открой нужный сайт и авторизуйся через ТПУ. Фронтенд создаёт PKCE и state. После возврата проверяет state и передаёт одноразовый code и исходный codeVerifier в POST /auth/login соответствующего сервиса. Для опубликованной админки адрес возврата — `https://153.51.178.217`, для локальной — `https://localhost:5173`. Адрес нужно разрешить в настройках приложения ТПУ. Статус API сам по себе не подтверждает работоспособность внешнего OAuth.
2. Браузер принимает HttpOnly cookies. Используй `credentials: 'include'`. На второй ВМ пути cookies разделены, прокси админки переписывает путь на `/api/`. Не смешивай разные хосты в одной сессии. Для отдельного хостинга пользовательского сайта предпочтителен собственный HTTPS-прокси на /api/ и /uploads/.
3. При истечении входа вызови POST /auth/refresh один раз. После успеха повтори исходное чтение. При повторном 401 предложи войти заново. Для выхода используй POST /auth/logout. Секрет приложения и ключ ТПУ хранятся на сервере, в сборку Vite попадает только публичный Client ID из настроек OAuth.
4. Для JSON передавай `Content-Type: application/json`. Даты передавай в ISO 8601 с часовым поясом. Подставляй значения вместо :id и :userId. Идентификаторы пользователей — строки UUID, идентификаторы мероприятий, заказов, товаров и уровней — целые числа. Для :email применяй encodeURIComponent.

| Ответ | Как интерпретировать |
|---|---|
| 200 / 201 / 204 | Успех. При 204 не вызывай response.json() |
| 400 | Проверь поля, типы и message в ответе |
| 401 | Сессия отсутствует или истекла. На входе проверь ответ провайдера |
| 403 | Не хватает прав либо действие с объектом недоступно |
| 404 | Ресурс отсутствует или путь закрыт прокси |
| 409 | Конфликт состояния, например недопустимый переход заказа |
| 429 | Превышен лимит запросов |
| 502 / 503 | Проверь прокси, готовность приложения и настройки внешнего сервиса |

<a id="examples"></a>
## Примеры

Проверка с Windows без изменения данных.

```powershell
$api = 'https://153.51.167.171/api'
$events = Invoke-RestMethod "$api/events"
$events | Select-Object id,title,status,startDate,currentParticipants
Invoke-RestMethod "$api/shop" | Select-Object id,name,points,stock
Invoke-RestMethod "$api/news?limit=3"
curl.exe -i https://153.51.178.217/api/auth/me
```

Последний запрос из нового терминала без браузерной сессии должен вернуть 401. В открытой админке после входа можно запросить статистику из кода приложения.

```js
const response = await fetch('/api/stats', { credentials: 'include' })
if (!response.ok) throw new Error('HTTP ' + response.status)
const { totals, eventsByStatus, ordersByStatus } = await response.json()
console.table(totals)
```

### Типовые операции

| Действие | Запрос | Пример JSON |
|---|---|---|
| Записаться на событие | POST /api/events/:id/register | `{"registrationType":"participant"}` |
| Оформить заказ | POST /api/shop/checkout | `{"items":[{"variantId":1,"quantity":1}],"pickupPointId":1}` |
| Отменить свой заказ | POST /api/orders/:id/cancel | `{"reason":"Не смогу забрать"}` |
| Изменить баллы | POST /admin-api/users/:id/points | `{"delta":25,"reason":"Участие в квизе"}` |
| Создать мероприятие | POST /admin-api/events | `{"title":"Квиз","description":"Командная игра","startDate":"2027-03-10T12:00:00Z","eventType":"study","status":"draft","location":"Кампус"}` |

Используй актуальные ID из GET. Для товара нужен ID варианта из variants, для пункта выдачи — id из GET /api/shop/pickup-points. При повторе оформления передавай один и тот же idempotencyKey в формате UUID для одной покупки. При создании нового заказа создай новый ключ.

В пользовательском сервисе предусмотрена последовательность pending → preparing → ready → completed. Владелец может отменить только pending. Для отмены требуется причина, для выдачи — код получения. Административный PATCH /admin-api/orders/:id меняет статус напрямую и не выполняет бизнес-логику возврата. Для отмены с возвратом используй POST /api/orders/:id/cancel с правами соответствующего сервиса. Не повторяй автоматически массовое начисление через /admin-api/events/:id/persons, оно может повторно увеличить баланс.

### Как читать таблицы

Гость — маршрут без обязательного JWT. Вход — сессия соответствующего сервиса. ADMIN и PF — роли. Проверки владельца, капитана и состояния заказа применяются дополнительно. «Закрыт» означает, что маршрут зарегистрирован в NestJS, но внешний Nginx отвечает 404. Ссылки DTO ведут к описаниям полей под таблицей. Знак ? после имени обозначает необязательное поле. Для query параметры передаются в URL, для body — в JSON.

<a id="user-api"></a>
## Пользовательский API · 76 маршрутов


### /api/admin

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/admin/event-types` | ADMIN | — | Справочник «Типы мероприятий» |
| POST | `/api/admin/event-types` | ADMIN | body [UpsertDictionaryDto](#user-upsertdictionarydto) | Создать тип мероприятия |
| PUT | `/api/admin/event-types/:id` | ADMIN | body [UpsertDictionaryDto](#user-upsertdictionarydto) | Изменить тип мероприятия |
| DELETE | `/api/admin/event-types/:id` | ADMIN | — | Удалить тип мероприятия |
| GET | `/api/admin/roles` | ADMIN | — | Справочник «Роли» |
| POST | `/api/admin/roles` | ADMIN | body [UpsertDictionaryDto](#user-upsertdictionarydto) | Создать роль |
| PUT | `/api/admin/roles/:id` | ADMIN | body [UpsertDictionaryDto](#user-upsertdictionarydto) | Изменить роль |
| DELETE | `/api/admin/roles/:id` | ADMIN | — | Удалить роль |
| POST | `/api/admin/users` | ADMIN | body [CreateAdminUserDto](#user-createadminuserdto) | Создать ADMIN/PF с парольной политикой |
| GET | `/api/admin/audit-log` | ADMIN | — | Журнал аудита действий |
| POST | `/api/admin/levels` | ADMIN | body [UpsertLevelDto](#user-upsertleveldto) | Создать уровень |
| PUT | `/api/admin/levels/:id` | ADMIN | body [UpsertLevelDto](#user-upsertleveldto) | Обновить уровень |
| DELETE | `/api/admin/levels/:id` | ADMIN | — | Удалить уровень |
| GET | `/api/admin/scoring-rules` | ADMIN | — | Матрица правил начисления |
| PUT | `/api/admin/scoring-rules` | ADMIN | body [UpsertScoringRuleDto](#user-upsertscoringruledto) | Создать/обновить правило (upsert tier+result) |
| DELETE | `/api/admin/scoring-rules/:id` | ADMIN | — | Удалить правило начисления |
| GET | `/api/admin/news` | ADMIN | — | Все новости, включая черновики |
| POST | `/api/admin/news` | ADMIN | body [CreateNewsDto](#user-createnewsdto) | Создать новость |
| PUT | `/api/admin/news/:id` | ADMIN | body [UpdateNewsDto](#user-updatenewsdto) | Изменить новость |
| DELETE | `/api/admin/news/:id` | ADMIN | — | Удалить новость |
| POST | `/api/admin/shop/items` | ADMIN | body [CreateShopItemDto](#user-createshopitemdto) | Создать товар |
| PUT | `/api/admin/shop/items/:id` | ADMIN | body [UpdateShopItemDto](#user-updateshopitemdto) | Изменить товар |
| DELETE | `/api/admin/shop/items/:id` | ADMIN | — | Удалить товар |
| GET | `/api/admin/shop/sizes` | ADMIN | — | Справочник размеров (S–XXL + «без размера») |
| GET | `/api/admin/shop/categories` | ADMIN | — | Список категорий |
| POST | `/api/admin/shop/categories` | ADMIN | body [CreateShopCategoryDto](#user-createshopcategorydto) | Создать категорию |
| DELETE | `/api/admin/shop/categories/:id` | ADMIN | — | Удалить категорию |

### /api/auth

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| POST | `/api/auth/test-login` | Закрыт | body [TestLoginDto](#user-testlogindto) | Тестовый вход (только dev: AUTH_TEST_LOGIN_ENABLED) |
| POST | `/api/auth/login` | Гость | body [TpuLoginDto](#user-tpulogindto) | Вход через TPU SSO OAuth 2.0 |
| POST | `/api/auth/logout` | Гость | — | Выход: отзыв access-токена |
| POST | `/api/auth/refresh` | Refresh cookie | — | Ротация пары токенов (RT в httpOnly cookie) |

### /api/events

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| POST | `/api/events/:id/attendance` | ADMIN | body [MarkAttendanceDto](#user-markattendancedto) | Отметить присутствие и начислить баллы (админ) |
| PUT | `/api/events/:id/tier` | ADMIN | body [UpdateEventTierDto](#user-updateeventtierdto) | Масштаб мероприятия: dorm/inst/univ/top |
| GET | `/api/events` | Гость | — | Все мероприятия |
| GET | `/api/events/my` | Вход | — | Мои мероприятия |
| GET | `/api/events/:id` | Гость | — | Одно мероприятие по id |
| POST | `/api/events/:id/register` | Вход | body [RegisterEventDto](#user-registereventdto) | Зарегистрироваться на мероприятие |
| DELETE | `/api/events/:id/unregister` | Вход | body [UnregisterEventDto](#user-unregistereventdto) | Отписаться от мероприятия (за 2 часа до начала) |
| GET | `/api/events/:id/teams` | Гость | — | Список команд мероприятия |
| POST | `/api/events/:id/teams` | Вход | body [CreateTeamDto](#user-createteamdto) | Создать команду (капитан) |

### /api/levels

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/levels` | Гость | — | Список уровней программы лояльности |
| GET | `/api/levels/scoring-rules` | Гость | — | Матрица правил начисления баллов |

### /api/metrics

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/metrics` | Закрыт | — | Метрики Prometheus |

### /api/news

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/news` | Гость | query limit | Опубликованные новости для ленты |

### /api/notifications

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/notifications` | Вход | query limit | Мои уведомления |
| PUT | `/api/notifications/read-all` | Вход | — | Пометить все уведомления прочитанными |
| PUT | `/api/notifications/:id/read` | Вход | — | Пометить одно уведомление прочитанным |
| DELETE | `/api/notifications/:id` | Вход | — | Удалить уведомление |

### /api/orders

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/orders` | Вход | — | Мои заказы |
| GET | `/api/orders/:id` | Вход | — | Детали моего заказа |
| GET | `/api/orders/:id/timeline` | Вход | — | Таймлайн статусов заказа |
| POST | `/api/orders/:id/transition` | Вход | body [TransitionOrderDto](#user-transitionorderdto) | Смена статуса администратором или отмена владельцем |
| POST | `/api/orders/:id/remind` | ADMIN | — | Напомнить о выдаче: письмо + счётчик |
| POST | `/api/orders/:id/mark-preparing` | ADMIN | — | Подтвердить заказ: pending → preparing |
| POST | `/api/orders/:id/mark-ready` | ADMIN | — | Готов к выдаче: preparing → ready (+код получения студенту) |
| POST | `/api/orders/:id/complete` | ADMIN | body [CompleteOrderDto](#user-completeorderdto) | Выдан: ready → completed (по коду получения студента) |
| POST | `/api/orders/:id/cancel` | Вход | body [CancelOrderDto](#user-cancelorderdto) | Отмена заказа с причиной |

### /api/profile

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/profile/orders` | Вход | — | Мои заказы (история покупок) |
| GET | `/api/profile/orders/:id` | Вход | — | Детали моего заказа |
| GET | `/api/profile/points` | Вход | query page, query limit | История баллов (постранично) |
| GET | `/api/profile/me` | Вход | — | Профиль: баланс, уровень, история |
| PUT | `/api/profile/pd-consent` | Вход | body [AcceptPdConsentDto](#user-acceptpdconsentdto) | Зафиксировать согласие на обработку ПДн |
| GET | `/api/profile/achievements` | Вход | — | Витрина достижений (факты получения) |

### /api/reports

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/reports/phys-ed-bonus` | ADMIN/PF | query [PhysEdBonusQueryDto](#user-physedbonusquerydto) | Экспорт бонусов физ-ры за семестр (JSON/CSV/XLSX) |

### /api/shop

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/shop` | Гость | — | Список товаров (варианты + остатки + категория) |
| GET | `/api/shop/pickup-points` | Гость | — | Активные точки выдачи |
| GET | `/api/shop/:id` | Гость | — | Карточка товара с вариантами |
| POST | `/api/shop/checkout` | Вход | body [CreateOrderDto](#user-createorderdto) | Оформление заказа (варианты + точка выдачи) |

### /api/teams

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/teams/my` | Вход | — | Мои команды (капитан/участник) |
| POST | `/api/teams/:id/join` | Вход | — | Подать заявку на вступление |
| POST | `/api/teams/:id/members/:userId/approve` | Вход | — | Одобрить заявку (капитан) |
| POST | `/api/teams/:id/members/:userId/reject` | Вход | — | Отклонить заявку (капитан) |
| PATCH | `/api/teams/:id` | Вход | body [UpdateTeamDto](#user-updateteamdto) | Управление командой (капитан): название / набор / капитанство |
| DELETE | `/api/teams/:id/leave` | Вход | — | Выйти из команды / распустить (капитан) |

### /api/user

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/user/me` | Вход | — | Профиль текущего пользователя |

### /api/users

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/api/users` | Вход | — | Проверка аутентификации |

### Поля запросов · user

<a id="user-upsertdictionarydto"></a>
#### UpsertDictionaryDto

- `code` — `string` · `MaxLength(50)`
- `name` — `string` · `MaxLength(100)`
- `description?` — `string` · `MaxLength(255)`

<a id="user-createadminuserdto"></a>
#### CreateAdminUserDto

- `email` — `string` · `IsEmail({}, { message: "Некорректный email" })`
- `password` — `string`
- `firstName` — `string` · `MinLength(2)`
- `lastName` — `string` · `MinLength(2)`
- `role` — `"ADMIN" | "PF"` · `IsIn(["ADMIN", "PF"])`
- `username?` — `string`

<a id="user-upsertleveldto"></a>
#### UpsertLevelDto

- `name` — `string` · `MaxLength(100)`
- `minPoints` — `number` · `IsInt() Min(0)`
- `description?` — `string | null`
- `bonusPercent?` — `number` · `IsInt() Min(0) Max(100)`
- `prize?` — `string | null`
- `color?` — `string`
- `code` — `string` · `MaxLength(40)`

<a id="user-upsertscoringruledto"></a>
#### UpsertScoringRuleDto

- `tier` — `string`
- `result` — `string`
- `basePoints` — `number` · `IsInt() Min(0)`
- `appliesToPhysEd` — `boolean`

<a id="user-createnewsdto"></a>
#### CreateNewsDto

- `title` — `string` · `MaxLength(200)`
- `slug?` — `string` · `MaxLength(220)`
- `excerpt` — `string` · `MaxLength(500)`
- `body` — `string`
- `coverKey?` — `string | null`
- `status?` — `"draft" | "published"` · `IsIn(["draft", "published"])`
- `publishedAt?` — `string` · `IsDateString()`
- `pinned?` — `boolean`

<a id="user-updatenewsdto"></a>
#### UpdateNewsDto

- `title?` — `string` · `MaxLength(200)`
- `slug?` — `string` · `MaxLength(220)`
- `excerpt?` — `string` · `MaxLength(500)`
- `body?` — `string`
- `coverKey?` — `string | null`
- `status?` — `"draft" | "published"` · `IsIn(["draft", "published"])`
- `publishedAt?` — `string | null` · `IsDateString()`
- `pinned?` — `boolean`

<a id="user-createshopitemdto"></a>
#### CreateShopItemDto

- `name` — `string`
- `description?` — `string`
- `price` — `number` · `IsInt() Min(0)`
- `image?` — `string`
- `points` — `number` · `IsInt() Min(0)`
- `categoryId?` — `number` · `IsInt()`
- `variants?` — `VariantInputDto[]`

<a id="user-updateshopitemdto"></a>
#### UpdateShopItemDto

- `name?` — `string`
- `description?` — `string | null`
- `price?` — `number` · `IsInt() Min(0)`
- `image?` — `string | null`
- `points?` — `number` · `IsInt() Min(0)`
- `categoryId?` — `number | null` · `IsInt()`
- `variants?` — `VariantInputDto[]`

<a id="user-createshopcategorydto"></a>
#### CreateShopCategoryDto

- `name` — `string`

<a id="user-testlogindto"></a>
#### TestLoginDto

- `email` — `string` · `IsEmail({}, { message: "Некорректный email" })`
- `password` — `string` · `MinLength(6, { message: "Пароль минимум 6 символов" })`

<a id="user-tpulogindto"></a>
#### TpuLoginDto

- `code` — `string`
- `codeVerifier` — `string`
- `state?` — `string`

<a id="user-markattendancedto"></a>
#### MarkAttendanceDto

- `attendances` — `AttendanceEntryDto[]`

<a id="user-updateeventtierdto"></a>
#### UpdateEventTierDto

- `tier` — `"dorm" | "inst" | "univ" | "top"` · `IsIn(["dorm", "inst", "univ", "top"])`

<a id="user-registereventdto"></a>
#### RegisterEventDto

- `eventId?` — `number | string`
- `registrationType` — `"participant" | "fan"` · `IsIn(["participant", "fan"])`
- `isCaptain?` — `boolean`

<a id="user-unregistereventdto"></a>
#### UnregisterEventDto

- `cancelReason?` — `string` · `MaxLength(200)`

<a id="user-createteamdto"></a>
#### CreateTeamDto

- `name` — `string` · `MaxLength(60)`

<a id="user-transitionorderdto"></a>
#### TransitionOrderDto

- `status` — `string` · `IsIn(["preparing", "ready", "completed", "cancelled"])`
- `reason?` — `string` · `MaxLength(500)`
- `pickupCode?` — `string`

<a id="user-completeorderdto"></a>
#### CompleteOrderDto

- `pickupCode` — `string`

<a id="user-cancelorderdto"></a>
#### CancelOrderDto

- `reason` — `string` · `MinLength(3) MaxLength(500)`

<a id="user-acceptpdconsentdto"></a>
#### AcceptPdConsentDto

- `version?` — `string` · `MaxLength(40)`
- `source?` — `string` · `MaxLength(40)`

<a id="user-physedbonusquerydto"></a>
#### PhysEdBonusQueryDto

- `semester?` — `string`
- `format?` — `"json" | "csv" | "xlsx"` · `IsIn(["json", "csv", "xlsx"])`

<a id="user-createorderdto"></a>
#### CreateOrderDto

- `items` — `OrderItemInputDto[]`
- `pickupPointId` — `number` · `IsInt()`
- `idempotencyKey?` — `string` · `IsUUID() MaxLength(64)`

<a id="user-updateteamdto"></a>
#### UpdateTeamDto

- `name?` — `string` · `MinLength(3) MaxLength(60)`
- `isOpen?` — `boolean`
- `captainId?` — `string` · `IsUUID()`

<a id="user-variantinputdto"></a>
#### VariantInputDto

- `sizeId` — `number` · `IsInt()`
- `colorId?` — `number | null` · `IsInt()`
- `stock?` — `number` · `IsInt() Min(0)`
- `sku?` — `string | null`

<a id="user-attendanceentrydto"></a>
#### AttendanceEntryDto

- `userId` — `string`
- `isPresent` — `boolean`
- `result?` — `"participation" | "prize" | "winner"` · `IsIn(["participation", "prize", "winner"])`
- `isCaptain?` — `boolean`
- `hasNomination?` — `boolean`
- `isInUniversityTeam?` — `boolean`

<a id="user-orderiteminputdto"></a>
#### OrderItemInputDto

- `variantId` — `number` · `IsInt()`
- `quantity` — `number` · `IsInt() Min(1)`


<a id="admin-api"></a>
## Административный API · 41 маршрут


### /admin-api/admin-emails

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/admin-emails` | ADMIN | — | Список email, которым разрешён вход в админку |
| POST | `/admin-api/admin-emails` | ADMIN | body [CreateAdminEmailDto](#admin-createadminemaildto) | Добавить email в whitelist админов |
| DELETE | `/admin-api/admin-emails/:email` | ADMIN | — | Убрать email из whitelist админов |

### /admin-api/auth

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| POST | `/admin-api/auth/test-login` | Закрыт | body [TestLoginDto](#admin-testlogindto) | Тестовый вход администратора (email + password, без TPU OAuth) |
| POST | `/admin-api/auth/login` | Гость | body [TpuLoginDto](#admin-tpulogindto), header origin, header referer | Вход через TPU OAuth (code flow + PKCE) |
| POST | `/admin-api/auth/refresh` | Refresh cookie | — | Обновить access-токен |
| POST | `/admin-api/auth/logout` | Гость | — | Выход — очистка cookies |
| GET | `/admin-api/auth/me` | ADMIN | — | Текущий администратор |

### /admin-api/events

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/events` | ADMIN | — | Список мероприятий (с числом регистраций) |
| GET | `/admin-api/events/:id` | ADMIN | — | Детали мероприятия по id |
| POST | `/admin-api/events` | ADMIN | body [CreateEventDto](#admin-createeventdto) | Создать мероприятие |
| PATCH | `/admin-api/events/:id` | ADMIN | body [UpdateEventDto](#admin-updateeventdto) | Обновить мероприятие |
| DELETE | `/admin-api/events/:id` | ADMIN | — | Удалить мероприятие |
| POST | `/admin-api/events/:id/publish` | ADMIN | — | Опубликовать (status=published) |
| POST | `/admin-api/events/:id/unpublish` | ADMIN | — | Снять с публикации (status=draft) |
| GET | `/admin-api/events/:id/persons` | ADMIN | — | Список участников мероприятия |
| POST | `/admin-api/events/:id/persons` | ADMIN | body [AwardPointsDto](#admin-awardpointsdto) | Отметить посещаемость и начислить баллы |

### /admin-api/levels

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/levels` | ADMIN | — | Список уровней |
| GET | `/admin-api/levels/:id` | ADMIN | — | Уровень по id |
| POST | `/admin-api/levels` | ADMIN | body [CreateLevelDto](#admin-createleveldto) | Создать уровень |
| PATCH | `/admin-api/levels/:id` | ADMIN | body [UpdateLevelDto](#admin-updateleveldto) | Обновить уровень |
| DELETE | `/admin-api/levels/:id` | ADMIN | — | Удалить уровень |

### /admin-api/orders

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/orders` | ADMIN | — | Список заказов (с user и items) |
| GET | `/admin-api/orders/:id` | ADMIN | — | Заказ по id |
| PATCH | `/admin-api/orders/:id` | ADMIN | body [UpdateOrderDto](#admin-updateorderdto) | Обновить статус заказа |
| DELETE | `/admin-api/orders/:id` | ADMIN | — | Удалить заказ |

### /admin-api/shop-items

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/shop-items` | ADMIN | — | Список товаров |
| GET | `/admin-api/shop-items/:id` | ADMIN | — | Товар по id |
| POST | `/admin-api/shop-items` | ADMIN | body [CreateShopItemDto](#admin-createshopitemdto) | Создать товар |
| PATCH | `/admin-api/shop-items/:id` | ADMIN | body [UpdateShopItemDto](#admin-updateshopitemdto) | Обновить товар |
| DELETE | `/admin-api/shop-items/:id` | ADMIN | — | Удалить товар |

### /admin-api/stats

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/stats` | ADMIN | — | Сводная статистика по всей системе |
| GET | `/admin-api/stats/users` | ADMIN | query limit | Топ-N пользователей по баллам |
| GET | `/admin-api/stats/events` | ADMIN | — | Мероприятия с числом регистраций |
| GET | `/admin-api/stats/recent` | ADMIN | query days | Активность за последние N дней |

### /admin-api/users

| Метод | Путь | Доступ | Параметры | Назначение |
|---|---|---|---|---|
| GET | `/admin-api/users` | ADMIN | — | Список всех пользователей |
| GET | `/admin-api/users/:id` | ADMIN | — | Пользователь по id |
| POST | `/admin-api/users` | ADMIN | body [CreateUserDto](#admin-createuserdto) | Создать пользователя (хеширует пароль) |
| PATCH | `/admin-api/users/:id` | ADMIN | body [UpdateUserDto](#admin-updateuserdto) | Обновить пользователя |
| DELETE | `/admin-api/users/:id` | ADMIN | — | Удалить пользователя |
| POST | `/admin-api/users/:id/points` | ADMIN | body [AdjustPointsDto](#admin-adjustpointsdto) | Начислить/списать баллы {delta, reason} |

### Поля запросов · admin

<a id="admin-createadminemaildto"></a>
#### CreateAdminEmailDto

- `email` — `string` · `IsEmail() MaxLength(254)`

<a id="admin-testlogindto"></a>
#### TestLoginDto

- `email` — `string` · `IsEmail()`
- `password` — `string` · `MinLength(1)`

<a id="admin-tpulogindto"></a>
#### TpuLoginDto

- `code` — `string`
- `codeVerifier` — `string`

<a id="admin-createeventdto"></a>
#### CreateEventDto

- `title` — `string` · `MaxLength(200)`
- `description` — `string`
- `fullDescription?` — `string`
- `eventType?` — `string` · `MaxLength(20)`
- `category?` — `string` · `MaxLength(50)`
- `status?` — `string` · `MaxLength(20)`
- `startDate` — `string` · `IsDateString()`
- `endDate?` — `string` · `IsDateString()`
- `registrationDeadline?` — `string` · `IsDateString()`
- `participantPoints?` — `number` · `IsInt() Min(0)`
- `fanPoints?` — `number` · `IsInt() Min(0)`
- `maxParticipants?` — `number` · `IsInt() Min(0)`
- `location?` — `string` · `MaxLength(200)`
- `address?` — `string` · `MaxLength(200)`
- `organizerId?` — `string`

<a id="admin-updateeventdto"></a>
#### UpdateEventDto

- `title?` — `string` · `MaxLength(200)`
- `description?` — `string`
- `fullDescription?` — `string`
- `eventType?` — `string` · `MaxLength(20)`
- `category?` — `string` · `MaxLength(50)`
- `status?` — `string` · `MaxLength(20)`
- `startDate?` — `string` · `IsDateString()`
- `endDate?` — `string` · `IsDateString()`
- `registrationDeadline?` — `string` · `IsDateString()`
- `participantPoints?` — `number` · `IsInt() Min(0)`
- `fanPoints?` — `number` · `IsInt() Min(0)`
- `maxParticipants?` — `number` · `IsInt() Min(0)`
- `location?` — `string` · `MaxLength(200)`
- `address?` — `string` · `MaxLength(200)`
- `organizerId?` — `string`

<a id="admin-awardpointsdto"></a>
#### AwardPointsDto

- `userIds` — `string[]` · `ArrayMinSize(1)`

<a id="admin-createleveldto"></a>
#### CreateLevelDto

- `name` — `string` · `MaxLength(100)`
- `minPoints` — `number` · `IsInt() Min(0)`
- `description?` — `string`
- `bonusPercent?` — `number` · `IsInt() Min(0)`
- `prize?` — `string`
- `color?` — `string` · `MaxLength(20)`

<a id="admin-updateleveldto"></a>
#### UpdateLevelDto

- `name?` — `string` · `MaxLength(100)`
- `minPoints?` — `number` · `IsInt() Min(0)`
- `description?` — `string`
- `bonusPercent?` — `number` · `IsInt() Min(0)`
- `prize?` — `string`
- `color?` — `string` · `MaxLength(20)`

<a id="admin-updateorderdto"></a>
#### UpdateOrderDto

- `status?` — `string` · `IsIn(['pending', 'preparing', 'ready', 'completed', 'cancelled']) MaxLength(20)`

<a id="admin-createshopitemdto"></a>
#### CreateShopItemDto

- `name` — `string` · `MaxLength(200)`
- `description?` — `string`
- `price` — `number` · `IsInt() Min(0)`
- `image?` — `string` · `MaxLength(255)`
- `points?` — `number` · `IsInt() Min(0)`

<a id="admin-updateshopitemdto"></a>
#### UpdateShopItemDto

- `name?` — `string` · `MaxLength(200)`
- `description?` — `string`
- `price?` — `number` · `IsInt() Min(0)`
- `image?` — `string` · `MaxLength(255)`
- `points?` — `number` · `IsInt() Min(0)`

<a id="admin-createuserdto"></a>
#### CreateUserDto

- `email` — `string` · `IsEmail()`
- `password` — `string` · `MinLength(6) MaxLength(255)`
- `firstName` — `string` · `MaxLength(150)`
- `lastName` — `string` · `MaxLength(150)`
- `middleName?` — `string` · `MaxLength(150)`
- `username?` — `string` · `MaxLength(150)`
- `group?` — `string` · `MaxLength(50)`
- `faculty?` — `string` · `MaxLength(100)`
- `role?` — `string` · `MaxLength(20)`

<a id="admin-updateuserdto"></a>
#### UpdateUserDto

- `firstName?` — `string` · `MaxLength(150)`
- `lastName?` — `string` · `MaxLength(150)`
- `middleName?` — `string` · `MaxLength(150)`
- `username?` — `string` · `MaxLength(150)`
- `email?` — `string` · `MaxLength(254)`
- `group?` — `string` · `MaxLength(50)`
- `faculty?` — `string` · `MaxLength(100)`
- `role?` — `string` · `MaxLength(20) IsIn(['USER', 'ADMIN'], { message: 'role должен быть USER или ADMIN' })`
- `totalPoints?` — `number` · `IsInt() Min(0)`

<a id="admin-adjustpointsdto"></a>
#### AdjustPointsDto

- `delta` — `number` · `IsInt()`
- `reason` — `string` · `MaxLength(255)`


<a id="demo"></a>
## Демоданные

На второй ВМ загружена партия `demo-sib-01`. До загрузки в базе был один пользователь. Новые аккаунты получили только роль USER, случайные непубликуемые пароли и адреса в зоне `@demo-sib-01.example.invalid`. Почта и уведомления на внешние адреса не отправлялись.

| Объект | Добавлено | Как найти |
|---|---:|---|
| Пользователи | 36 | Фильтр по demo-sib-01 |
| Мероприятия | 16 | Заголовок начинается с [Демо] |
| Регистрации | 187 | Участники и болельщики на 14 событиях |
| Товары и варианты | 4 и 7 | Категория «Сувениры [Демо]» |
| Пункт выдачи | 1 | [Демо] Выдача сувениров |
| Заказы | 25 | DEMO-SIB-101 … DEMO-SIB-125, по пять в каждом статусе |
| Новости | 3 | slug начинается с demo-sib-01- |
| Внутренние уведомления | 36 | По одному на новый профиль |

Истории баллов включают начальные значения, начисления, покупки и возвраты. На момент загрузки проверены суммы по каждому пользователю и каждому заказу. Заказы показывают исходное состояние, полная цепочка переходов и реальные коды выдачи не моделировались. Данные попадают в общую статистику и публичные списки. Перед реальным запуском их нужно отделить от рабочих записей.

Скрипт `~/tpu/demo.cjs` на ВМ выполняет одну транзакцию и пропускает повтор при наличии демопользователей. Не включай его в деплой. Штатный `prisma/seed.ts` очищает таблицы. Для работающей базы не запускай сброс и заполнение из dev-сценариев.

### Проверка состояния

```powershell
ssh iap@153.51.167.171 "cd ~/tpu && sudo docker compose ps"
ssh iap@153.51.167.171 "cd ~/tpu && sudo docker compose exec -T backend /app/node_modules/.bin/prisma migrate status"
ssh user@153.51.178.217 "sudo nginx -t"
```

Фронтенд обслуживается из `/var/www/siblions`. Если поменялся адрес ВМ API, на первой ВМ выполни `sudo siblions-backend НОВЫЙ_IP`. Скрипт проверяет сертификат и ожидает 401 на защищённом маршруте без входа. На локальной машине отдельно обнови ADMIN_BACKEND_ORIGIN в .env.local и перезапусти Vite. Для новой ВМ с другим сертификатом потребуется также обновить доверенную публичную копию сертификата.

<a id="delivery"></a>
## CI/CD для двух виртуалок

[Инструкция по проверкам, выпуску и откату](CI-CD.md). Push запускает проверки. Публикация выполняется вручную из основной ветки через GitHub Actions.
