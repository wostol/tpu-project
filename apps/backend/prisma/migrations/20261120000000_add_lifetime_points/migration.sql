-- Задача 2: lifetimePoints — всего заработано баллов за всё время (только растёт).
-- Уровень программы считается от lifetimePoints, а не от totalPoints,
-- поэтому покупка мерча не снижает уровень пользователя.

ALTER TABLE "User" ADD COLUMN "lifetimePoints" INTEGER NOT NULL DEFAULT 0;

-- Бэкфилл для существующих пользователей:
-- lifetimePoints = сумма всех положительных начислений в PointsHistory.
-- (totalPoints уже уменьшен покупками, поэтому напрямую его не копируем —
--  иначе уровень «откатится» назад для тех, кто уже тратил баллы.)
UPDATE "User" u
SET "lifetimePoints" = COALESCE(
  (SELECT SUM(p."points") FROM "PointsHistory" p
   WHERE p."userId" = u."id" AND p."points" > 0),
  u."totalPoints"
);
