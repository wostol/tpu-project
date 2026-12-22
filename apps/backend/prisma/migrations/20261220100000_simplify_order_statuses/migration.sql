-- ЖЦ заказа: 8 → 5 статусов (ответ владельца на вопрос 5 аудита).
--
--   PENDING → PREPARING | CANCELLED
--   PREPARING → READY | CANCELLED
--   READY → COMPLETED | CANCELLED
--   COMPLETED / CANCELLED — терминальные.
--
-- Убраны processing / picked_up / refunded: при выдаче «из рук в руки»
-- они не несут отдельного пользовательского смысла. Пользователь в любом
-- случае видит просто «Отменён»; кто отменил и по какой причине уже
-- сохранён в OrderStatusHistory (changedById/reason) — перенимается как есть.
--
-- Маппинг существующих данных:
--   processing → preparing   (единственный «в работе» вместо двух)
--   picked_up  → completed   (выдача = завершение при передаче из рук в руки)
--   refunded   → cancelled   (разница «кто отменил» — в истории, не в статусе)
--
-- Порядок строк ОБЯЗАТЕЛЕН: OrderStatusHistory ссылается на статусы с
-- ON DELETE RESTRICT — сначала перепривязываем историю, затем заказы,
-- и только потом удаляем строки справочника. Всё выполняется в одной
-- транзакции (Prisma оборачивает migration.sql целиком).
--
-- На пустой/теневой БД (prisma migrate dev) эти UPDATE/DELETE — no-op:
-- строки справочника появляются из сида, а не из миграций.

-- 1. Таймлайн: перенаправляем from/to со удалённых кодов на новые.
UPDATE "OrderStatusHistory" h
SET "fromStatusId" = ns.id
FROM "OrderStatus" os, "OrderStatus" ns
WHERE h."fromStatusId" = os.id
  AND os.code IN ('processing', 'picked_up', 'refunded')
  AND ns.code = (CASE os.code
                    WHEN 'processing' THEN 'preparing'
                    WHEN 'picked_up'  THEN 'completed'
                    ELSE 'cancelled' END);

UPDATE "OrderStatusHistory" h
SET "toStatusId" = ns.id
FROM "OrderStatus" os, "OrderStatus" ns
WHERE h."toStatusId" = os.id
  AND os.code IN ('processing', 'picked_up', 'refunded')
  AND ns.code = (CASE os.code
                    WHEN 'processing' THEN 'preparing'
                    WHEN 'picked_up'  THEN 'completed'
                    ELSE 'cancelled' END);

-- 2. Текущий статус заказов (cancelReason у refunded уже сохранён — не трогаем).
UPDATE "Order" o
SET "statusId" = ns.id,
    "updatedAt" = now()
FROM "OrderStatus" os, "OrderStatus" ns
WHERE o."statusId" = os.id
  AND os.code IN ('processing', 'picked_up', 'refunded')
  AND ns.code = (CASE os.code
                    WHEN 'processing' THEN 'preparing'
                    WHEN 'picked_up'  THEN 'completed'
                    ELSE 'cancelled' END);

-- 3. Удаление упразднённых статусов из справочника
--    (history/orders уже не ссылаются — RESTRICT пройдёт).
DELETE FROM "OrderStatus" WHERE code IN ('processing', 'picked_up', 'refunded');
