-- Догоняющая миграция ограничений (аудит: П1 — «схема обещает, база не даёт»,
-- П2 — дубликаты вариантов «без цвета», П4/Q7 — домены кодов).
--
-- Правило §11 проекта: всё, что не выражается Prisma DSL (CHECK, частичные
-- индексы), живёт ТОЛЬКО в SQL-миграциях; в schema.prisma — комментарии.
--
-- Практика безопасных миграций на таблицах с данными:
--   ADD CONSTRAINT ... NOT VALID  — мгновенно, без сканирования таблицы;
--   VALIDATE CONSTRAINT ...       — скан, но не блокирует параллельные записи.
-- Если VALIDATE падает — в таблице есть данные вне домена: их видно сразу,
-- это желаемое поведение (surface bad data), а не тихая порча.

-- ── User: балансы неотрицательны (страховка К1 на уровне БД) ───────────
ALTER TABLE "User" ADD CONSTRAINT user_points_nonnegative_chk
  CHECK ("totalPoints" >= 0 AND "lifetimePoints" >= 0 AND "physEdBonus" >= 0)
  NOT VALID;
ALTER TABLE "User" VALIDATE CONSTRAINT user_points_nonnegative_chk;

-- ── Sport: командный вид спорта ⇒ состав задан и корректен ─────────────
ALTER TABLE "Sport" ADD CONSTRAINT sport_team_sizes_chk
  CHECK (NOT "isTeam" OR (
    "teamMinSize" IS NOT NULL AND "teamMaxSize" IS NOT NULL
    AND "teamMinSize" >= 1 AND "teamMaxSize" >= "teamMinSize"))
  NOT VALID;
ALTER TABLE "Sport" VALIDATE CONSTRAINT sport_team_sizes_chk;

-- ── Size.kind ───────────────────────────────────────────────────────────
ALTER TABLE "Size" ADD CONSTRAINT size_kind_domain_chk
  CHECK ("kind" IN ('apparel', 'none'))
  NOT VALID;
ALTER TABLE "Size" VALIDATE CONSTRAINT size_kind_domain_chk;

-- ── ShopItemVariant: остаток неотрицателен (П1) ─────────────────────────
ALTER TABLE "ShopItemVariant" ADD CONSTRAINT variant_stock_nonnegative_chk
  CHECK ("stock" >= 0)
  NOT VALID;
ALTER TABLE "ShopItemVariant" VALIDATE CONSTRAINT variant_stock_nonnegative_chk;

-- П2: уникальность пары (товар, размер) для вариантов БЕЗ цвета.
-- В Postgres NULL ≠ NULL: обычный UNIQUE (itemId, sizeId, colorId) позволяет
-- сколько угодно строк «товар, размер M, без цвета» — остаток задваивается.
-- Частичный индекс закрывает дыру (эквивалент NULLS NOT DISTINCT, PG15+ не нужен).
CREATE UNIQUE INDEX "ShopItemVariant_item_size_nocolor_uniq"
  ON "ShopItemVariant"("itemId", "sizeId")
  WHERE "colorId" IS NULL;

-- ── OrderStatus: 5 кодов нового ЖЦ (П4, минимальный вариант) ────────────
-- Выполняется ПОСЛЕ 20261220100000_simplify_order_statuses — лишних кодов
-- в таблице уже нет, VALIDATE проходит на оставшихся пяти.
ALTER TABLE "OrderStatus" ADD CONSTRAINT order_status_code_domain_chk
  CHECK ("code" IN ('pending', 'preparing', 'ready', 'completed', 'cancelled'))
  NOT VALID;
ALTER TABLE "OrderStatus" VALIDATE CONSTRAINT order_status_code_domain_chk;

-- ── EventRegistration: тип, статус, результат (П4) ──────────────────────
ALTER TABLE "EventRegistration" ADD CONSTRAINT event_registration_type_chk
  CHECK ("registrationType" IN ('participant', 'fan'))
  NOT VALID;
ALTER TABLE "EventRegistration" VALIDATE CONSTRAINT event_registration_type_chk;

ALTER TABLE "EventRegistration" ADD CONSTRAINT event_registration_status_chk
  CHECK ("status" IN ('registered', 'attended', 'cancelled'))
  NOT VALID;
ALTER TABLE "EventRegistration" VALIDATE CONSTRAINT event_registration_status_chk;

ALTER TABLE "EventRegistration" ADD CONSTRAINT event_registration_result_chk
  CHECK ("result" IS NULL OR "result" IN ('participation', 'prize', 'winner'))
  NOT VALID;
ALTER TABLE "EventRegistration" VALIDATE CONSTRAINT event_registration_result_chk;

-- ── TeamMember: статус членства (П4) ────────────────────────────────────
ALTER TABLE "TeamMember" ADD CONSTRAINT team_member_status_chk
  CHECK ("status" IN ('pending', 'approved', 'rejected', 'left'))
  NOT VALID;
ALTER TABLE "TeamMember" VALIDATE CONSTRAINT team_member_status_chk;

-- ── Event: масштаб (П4) ─────────────────────────────────────────────────
ALTER TABLE "Event" ADD CONSTRAINT event_tier_chk
  CHECK ("tier" IN ('dorm', 'inst', 'univ', 'top'))
  NOT VALID;
ALTER TABLE "Event" VALIDATE CONSTRAINT event_tier_chk;

-- ── NewsPost: статус + published ⇒ publishedAt (П1) ─────────────────────
ALTER TABLE "NewsPost" ADD CONSTRAINT news_status_domain_chk
  CHECK ("status" IN ('draft', 'published'))
  NOT VALID;
ALTER TABLE "NewsPost" VALIDATE CONSTRAINT news_status_domain_chk;

ALTER TABLE "NewsPost" ADD CONSTRAINT news_published_at_chk
  CHECK ("status" <> 'published' OR "publishedAt" IS NOT NULL)
  NOT VALID;
ALTER TABLE "NewsPost" VALIDATE CONSTRAINT news_published_at_chk;

-- ── Notification.linkType (Q7: «фронт ещё не различает, но надо сделать») ─
ALTER TABLE "Notification" ADD CONSTRAINT notification_link_type_chk
  CHECK ("linkType" IS NULL OR "linkType" IN ('order', 'event', 'team', 'achievement'))
  NOT VALID;
ALTER TABLE "Notification" VALIDATE CONSTRAINT notification_link_type_chk;

-- ── PointsHistory.entryType (П4) ────────────────────────────────────────
ALTER TABLE "PointsHistory" ADD CONSTRAINT points_history_entry_type_chk
  CHECK ("entryType" IN ('points', 'purchase', 'phys_ed_bonus', 'refund'))
  NOT VALID;
ALTER TABLE "PointsHistory" VALIDATE CONSTRAINT points_history_entry_type_chk;
