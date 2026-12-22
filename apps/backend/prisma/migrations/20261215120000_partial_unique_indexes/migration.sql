-- B-201 (Этап Р4): частичные уникальные индексы К1/К2/К3 + UserAchievement (Э6).
--
-- ЭКВИВАЛЕНТ пакета, заявленного в комментариях схемы (20261212110000 /
-- 110500 / 111000 + коррекция К3 из 20261213120000): те миграции не попали
-- в сквош-миграции new_db/new_db_2, поэтому схема «обещает», а база не даёт.
-- Этот файл закрывает долг одним пакетом. Правило плана БД §11: частичные
-- индексы живут ТОЛЬКО в SQL-миграциях, в schema.prisma — только комментарии
-- (Prisma DSL не умеет partial unique).
--
-- ПОЧЕМУ prisma migrate dev НЕ «ЧИНИТ» ЭТИ ИНДЕКСЫ (§11, D6/D5):
--   движок схемы Prisma игнорирует индексы с WHERE-предикатом при
--   диффе schema.prisma ↔ миграции (не может их выразить → не видит).
--   Поэтому: (1) их НЕЛЬЗЯ объявлять в schema.prisma как @@unique —
--   migrate начнёт войну с базой; (2) после применения этого файла
--   `prisma migrate dev` не предлагает ни создать, ни удалить их.
--   Проверка после применения: `npx prisma migrate dev` → «Already in
--   sync», новых миграций не появляется (см. root/DEPLOY.md, §Р4).
--
-- ПЕРЕД применением на проде: бэкап (root/scripts/backup-db.sh).
--
-- СОСТАВ (DB.md §4 «Уникальности и правила повторного входа»):
--   К1  event_registration_active_uniq  — одна АКТИВНАЯ регистрация
--       (registered|attended) на пару (userId, eventId); отменённая
--       строка — история, повторный вход после отмены создаёт новую (D6).
--   К3  event_registration_captain_uniq — ИСПРАВЛЕННАЯ версия из
--       20261213120000: капитанов на событии СТОЛЬКО, СКОЛЬКО КОМАНД
--       (по одному на команду, Team.captainId); индекс держит инвариант
--       «одна активная капитанская запись на пользователя в событии» —
--       один игрок не капитанит две команды одного события. Исходный
--       вариант «UNIQUE(eventId) WHERE isCaptain» (DB.md §4, ред. 3)
--       противоречил бы ТЗ B-015 после коррекции: сломал бы создание
--       второй команды (волейбол 6+1, футбол 11 — команд несколько).
--   К2  team_member_event_uniq — один пользователь в одной команде
--       события по активным заявкам/членствам (D5: pending|approved);
--       rejected/left — история, вступить в другую команду можно.
--   К2  team_member_team_uniq  — повторная заявка в ТУ ЖЕ команду после
--       rejected/left — новая строка, дублей активных нет.
--   Э6  user_achievement_lifetime_uniq / user_achievement_season_uniq —
--       пожизненная ачивка — один раз; сезонная — один раз в сезон
--       (глобального UNIQUE(userId, achievementId) в БД больше нет:
--       он запрещал бы сезонную повторную выдачу, D14).
--
-- Проверка после применения (psql):
--   \di *uniq*
--   INSERT дубля активной регистрации → ERROR 23505 (unique violation).

-- К1 (D6, §3.3): активная пара «пользователь — событие».
CREATE UNIQUE INDEX "event_registration_active_uniq"
    ON "EventRegistration"("userId", "eventId")
    WHERE status IN ('registered', 'attended');

-- К3, исправленная редакция (ТЗ B-015, §3.3): одна активная капитанская
-- запись на (событие, пользователь); «по одному капитану на команду»
-- держит Team.captainId (скалярный FK).
CREATE UNIQUE INDEX "event_registration_captain_uniq"
    ON "EventRegistration"("eventId", "userId")
    WHERE "isCaptain" = true AND status IN ('registered', 'attended');

-- К2 (D5, §3.4): «один пользователь — одна команда на событие».
CREATE UNIQUE INDEX "team_member_event_uniq"
    ON "TeamMember"("eventId", "userId")
    WHERE status IN ('pending', 'approved');

-- К2 (D6, §3.4): активная строка в конкретной команде не дублируется.
CREATE UNIQUE INDEX "team_member_team_uniq"
    ON "TeamMember"("teamId", "userId")
    WHERE status IN ('pending', 'approved');

-- Э6 (§3.9, D14): пожизненная ачивка — один раз (seasonId IS NULL).
CREATE UNIQUE INDEX "user_achievement_lifetime_uniq"
    ON "UserAchievement"("userId", "achievementId")
    WHERE "seasonId" IS NULL;

-- Э6 (§3.9, D14): сезонная ачивка — один раз в сезон.
CREATE UNIQUE INDEX "user_achievement_season_uniq"
    ON "UserAchievement"("userId", "achievementId", "seasonId")
    WHERE "seasonId" IS NOT NULL;
