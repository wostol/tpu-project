import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import styles from "./CartPage.module.css";
import useAuth from "../auth/useAuth";
import useAuthStore from "../auth/authStore";
import { useProfile } from "../Profile/useProfile";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "../Shop/ProductGlyph";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import MapModal from "../components/ui/MapModal";
import { showToast } from "../components/ui/Toast";
import { error as logError } from "../lib/logger";
import {
  formatPoints,
  pluralizePoints,
  pluralizePositions,
} from "../lib/plural";
import {
  useCartStore,
  migrateLegacyCart,
  cartTotalCount,
} from "../Shop/cartStore";

/* ─────────────────────────────────────────────────────────────────────
   Корзина по DESIGN.md v2/v3 + tokens.css v3.1.1.

   Что изменилось против предыдущей версии (аудит тёмной темы):
   • все поверхности/чернила/линии — только семантические токены
     (--surface-*, --ink-*, --line-*, статус-пары §2.3) — зебра
     «тёмный ground + светлые панели» исчезает во всех трёх осях тем;
   • hero: H1 32/40 --ink-12, лид ≤52ch 16/24 --ink-11, полоса —
     --surface-ground с радиальными подсветками brand-tint (navy-на-чёрном
     запрещён §2.5/§7);
   • primary-CTA «Оформить заказ» — navy --brand-fill (вариант A §2.5),
     зелёный остаётся только балансом/статусом, «Итого к списанию» —
     ink-12, НЕ зелёное (§1.2);
   • уведомления — канонический тост (bottom centre pill, §6); ПОСЛЕ
     ревью корзины (запрос владельца) подтверждение через ConfirmDialog
     получают ТРИ действия: удаление позиции кнопкой «Удалить»,
     удаление через минус на последней штуке и оформление заказа —
     пользователь явно подтверждает действие; undo-кнопка в тосте
     остаётся второй линией обороны; очистка корзины — confirm как
     раньше (массовое действие, красная solid §2.7);
   • ошибка оформления — НЕ модалка: error-summary вверху панели итогов,
     focus на него, поле-виновник (селект точки) помечается aria-invalid,
     форма не сбрасывается (§6);
   • строка позиции: свотч с собственной границей 0.5px (§4), вариант
     (цвет/размер) 13/20 ink-10, степпер, цена 16/24 700 ink-12
     tabular-nums, «Удалить» icon+label; удаление строки — collapse
     grid-template-rows 1fr→0fr + opacity (200/150ms, §5);
   • состояния: skeleton строк (шиммер --skeleton-*), error-панель §6,
     пустое состояние, офлайн-бейдж;
   • доступность: все числа tabular-nums, live-регион пересчёта итога
     (polite, полный контекст), счётчик позиций — live, фокус 2px
     --focus-ring, цели ≥24 web / 44 (pointer: coarse), phone floor 15px.

   Бизнес-логика сохранена без изменений контрактов (стор + API):
   строка = ВАРИАНТ (variantId × quantity) (D16); checkout — ОБЯЗАТЕЛЬНАЯ
   точка выдачи + ключ идемпотентности UUID (§6 аудита, B-008/B-021);
   скидка платины −10 % — превью только на услуги ФОЦ (решение за
   сервером); услуга — qty = 1 без степпера; легаси-корзина
   синхронизируется syncWithCatalog после загрузки каталога.
   Количество ограничено остатком варианта: add() в cartStore получает
   maxStock и не даёт накопить больше наличного, степпер и checkout
   проверяют остаток (запрос владельца: «100 кружек при 5 в наличии»
   невозможно).
   ───────────────────────────────────────────────────────────────────── */

const FOC_SERVICES = "foc_services";
const FOC_DISCOUNT_PERCENT = 10; // зеркало create-order.use-case (B-021)
const ROW_EXIT_MS = 150; // collapse 1fr→0fr (§5: exit короче enter)
const ERROR_ID = "cart-checkout-error"; // aria-describedby на CTA

/** UUID ключа идемпотентности (IsUUID на DTO — фолбэк формата v4). */
const uuid4 = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

/** Титул строки: название + цвет/размер для мерча (аудит §3). */
const rowTitle = (row) => {
  const bits = [];
  if (row.variant.colorName) bits.push(row.variant.colorName);
  if (row.variant.sizeCode && row.variant.sizeCode !== "none") {
    bits.push(`размер ${row.variant.sizeName}`);
  }
  return bits.length
    ? `${row.product.name} · ${bits.join(", ")}`
    : row.product.name;
};

/** Мета услуги из названия: «(10 посещений)» → «10 посещений». */
const serviceMeta = (row) => {
  const m = row.product.name.match(/\(([^)]+)\)/);
  if (!m) return null;
  const v = m[1].trim();
  return /^(месяц|неделя|год|полгода|день)$/i.test(v) ? `на ${v}` : v;
};

const isServiceRow = (row) => row.product.categoryName === FOC_SERVICES;

/** Строка варианта: «чёрная · размер M» / «10 посещений · доступно» / —. */
const variantLine = (row, service, meta) => {
  if (service) return meta ? `${meta} · доступно` : "доступно";
  const bits = [];
  if (row.variant.colorName) bits.push(row.variant.colorName);
  if (row.variant.sizeCode && row.variant.sizeCode !== "none") {
    bits.push(`размер ${row.variant.sizeName}`);
  }
  return bits.length ? bits.join(" · ") : "—"; // en dash — нет значения
};

/* ── Иконки (один набор, stroke currentColor, decorative) ──────────── */

const MinusIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M5 12h14" />
  </svg>
);

const PlusIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const TrashIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

const CartIcon = () => (
  <svg
    width="30"
    height="30"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z" />
  </svg>
);

const PinIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 21s-7-5.1-7-11a7 7 0 0 1 14 0c0 5.9-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.6" />
  </svg>
);

/* ── Строка позиции (чистая вёрстка — используется и в живом списке) ── */

const RowView = ({ row, onDecrease, onIncrease, onRemove }) => {
  const service = isServiceRow(row);
  const meta = service ? serviceMeta(row) : null;
  const overStock = !service && row.quantity > row.variant.stock;
  const atMax = !service && row.quantity >= row.variant.stock;

  return (
    <article className={styles.row}>
      {/* Свотч: собственная граница 0.5px (§4) — белый товар не исчезает
          на светлой панели; фон sunken, глиф — currentColor. */}
      <div className={styles.swatch}>
        <SafeImage
          src={imageUrl(row.product.image)}
          alt={row.product.name}
          fallback={
            <ProductGlyph
              name={row.product.name}
              colorHex={row.variant.colorHex ?? null}
              size={44}
            />
          }
        />
      </div>

      <div className={styles.rowInfo}>
        <h3 className={styles.rowTitle}>{row.product.name}</h3>
        <p className={styles.rowVariant}>{variantLine(row, service, meta)}</p>
        {!service && (
          <p
            className={`${styles.rowStock}${overStock ? ` ${styles.stockWarn}` : ""}`}
          >
            {overStock
              ? `В наличии только ${row.variant.stock} шт. — уменьшите количество`
              : `В наличии: ${row.variant.stock} шт.`}
          </p>
        )}
      </div>

      <div className={styles.rowActions}>
        {/* Услуга (ФОЦ): qty = 1 без степпера (аудит §2). */}
        {service ? (
          <span className={styles.qtyFixed} aria-label="Количество: 1">
            × 1
          </span>
        ) : (
          <div
            className={styles.stepper}
            role="group"
            aria-label={`Количество: ${row.product.name}`}
          >
            <button
              type="button"
              className={styles.stepBtn}
              onClick={() => onDecrease(row)}
              aria-label={`Уменьшить количество: ${row.product.name}`}
            >
              <MinusIcon />
            </button>
            <span className={styles.qty} aria-hidden="true">
              {row.quantity}
            </span>
            <button
              type="button"
              className={styles.stepBtn}
              onClick={() => onIncrease(row)}
              aria-label={`Увеличить количество: ${row.product.name}`}
              disabled={atMax}
            >
              <PlusIcon />
            </button>
          </div>
        )}

        <p className={styles.rowPrice}>
          {formatPoints(row.product.points * row.quantity)}
        </p>

        <button
          type="button"
          className={styles.remove}
          onClick={() => onRemove(row)}
          aria-label={`Удалить: ${rowTitle(row)}`}
        >
          <TrashIcon />
          <span>Удалить</span>
        </button>
      </div>
    </article>
  );
};

/**
 * Обёртка строки: enter/exit через grid-template-rows 0fr↔1fr + opacity
 * (§5: без keyframes на re-triggerable, прерываемо). Живая строка
 * сворачивается на удалении (removing=true), а после 150ms уходит из
 * стора — соседи подъезжают плавно, без скачка.
 */
const LiveShell = ({ removing, delay, children }) => {
  const [entered, setEntered] = useState(false);
  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  const open = entered && !removing;
  return (
    <div
      className={`${styles.rowShell}${open ? ` ${styles.rowShellOpen}` : ""}`}
      style={{ transitionDelay: open ? `${delay}ms` : "0ms" }}
    >
      <div className={styles.rowClip}>{children}</div>
    </div>
  );
};

/* ── Скелетон загрузки (§6.9: шиммер --skeleton-*, авто-флип тем) ──── */

const CartSkeletonView = () => (
  <>
    <p className={styles.srOnly} role="status">
      Загружаем корзину…
    </p>
    <div className={styles.layout} aria-hidden="true">
      <section className={styles.panel}>
        <span className={`${styles.skel} ${styles.skelBlock}`} />
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.skelRow}>
            <span className={`${styles.skel} ${styles.skelSwatch}`} />
            <span className={styles.skelLines}>
              <span className={`${styles.skel} ${styles.skelLine}`} />
              <span className={`${styles.skel} ${styles.skelLineShort}`} />
            </span>
            <span className={`${styles.skel} ${styles.skelTail}`} />
          </div>
        ))}
      </section>
      <aside className={styles.summaryPanel}>
        <span className={`${styles.skel} ${styles.skelPlate}`} />
        <span className={`${styles.skel} ${styles.skelLine}`} />
        <span className={`${styles.skel} ${styles.skelLine}`} />
        <span className={`${styles.skel} ${styles.skelTotal}`} />
        <span className={`${styles.skel} ${styles.skelCta}`} />
      </aside>
    </div>
  </>
);

/* ───────────────────────────────────────────────────────────────────── */

function CartPage() {
  const cartItems = useCartStore((s) => s.items);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const removeItem = useCartStore((s) => s.remove);
  const clearCart = useCartStore((s) => s.clear);
  const syncWithCatalog = useCartStore((s) => s.syncWithCatalog);

  const [products, setProducts] = useState([]);
  const [productsStatus, setProductsStatus] = useState("loading");
  const [pickupPoints, setPickupPoints] = useState([]);
  const [pickupPointId, setPickupPointId] = useState(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  /* Строка, чьё удаление ждёт подтверждения: кнопка «Удалить» или
     минус на последней штуке — одинаково через ConfirmDialog. */
  const [removeTarget, setRemoveTarget] = useState(null);
  /* Оформление заказа — подтверждающий диалог до списания баллов. */
  const [checkoutConfirmOpen, setCheckoutConfirmOpen] = useState(false);
  /* variantId → true: строка в процессе collapse-удаления. */
  const [removing, setRemoving] = useState({});
  const [submitErrors, setSubmitErrors] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { profile, refresh: refreshProfile } = useProfile();
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const pickupSelectRef = useRef(null);
  const errorSummaryRef = useRef(null);

  /* Ключ идемпотентности checkout (§6 аудита): живёт до успешного
     оформления; повтор запроса (двойной клик, ретрай) возвращает уже
     созданный заказ, не списывая баллы дважды. */
  const idempotencyKeyRef = useRef(null);
  const getIdempotencyKey = () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = uuid4();
    return idempotencyKeyRef.current;
  };

  /* ── Офлайн-бейдж (§6: состояние наравне с остальными) ────────────── */
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  /* ── Каталог + точки выдачи ───────────────────────────────────────── */
  const loadCatalog = useCallback(async () => {
    setProductsStatus("loading");
    try {
      const [items, points] = await Promise.all([
        apiRequest("/shop"),
        apiRequest("/shop/pickup-points").catch(() => []),
      ]);
      const list = Array.isArray(items) ? items : [];
      setProducts(list);
      setPickupPoints(Array.isArray(points) ? points : []);
      // Точка выдачи по умолчанию — первая активная (D17: выбор обязателен).
      setPickupPointId(
        (prev) =>
          prev ??
          (Array.isArray(points) && points.length ? points[0].id : null),
      );
      setProductsStatus("ready");
      // Легаси-корзина (productId без варианта) мапится на варианты.
      const changed = syncWithCatalog(list);
      if (changed > 0) {
        showToast({
          tone: "info",
          title: "Корзина обновлена",
          message: "Часть товаров изменилась — проверьте состав корзины",
        });
      }
    } catch (error) {
      logError("Ошибка загрузки каталога:", error);
      setProductsStatus("error");
    }
  }, [syncWithCatalog]);

  useEffect(() => {
    migrateLegacyCart();
    loadCatalog();
  }, [loadCatalog]);

  /* ── Производные величины (бизнес-логика прежняя) ────────────────── */

  /* Строки корзины: слияние стора с каталогом (продукт + вариант). */
  const rows = useMemo(
    () =>
      cartItems
        .map((ci) => {
          const product = products.find((p) => p.id === ci.productId) ?? null;
          const variant =
            product && ci.variantId != null
              ? ((product.variants ?? []).find((v) => v.id === ci.variantId) ??
                null)
              : null;
          return { ...ci, product, variant };
        })
        .filter((r) => r.product && r.variant),
    [cartItems, products],
  );

  /* Товары, чей вариант исчез из каталога — просим обновить. */
  const staleCount = cartItems.length - rows.length;

  const totalQty = cartTotalCount(cartItems);
  const totalPointsCost = rows.reduce(
    (sum, r) => sum + (r.product ? r.product.points * r.quantity : 0),
    0,
  );

  /* Скидка платины — ПРЕВЬЮ зеркально серверу (create-order.use-case).
     Финальное решение — на checkout (B-021). */
  const isPlatinum = profile?.level?.code === "platinum";
  const platinumDiscount = isPlatinum
    ? rows
        .filter((r) => r.product.categoryName === FOC_SERVICES)
        .reduce(
          (sum, r) =>
            sum +
            (r.product.points -
              Math.max(
                0,
                Math.round(r.product.points * (1 - FOC_DISCOUNT_PERCENT / 100)),
              )) *
              r.quantity,
          0,
        )
    : 0;
  const grandTotal = Math.max(0, totalPointsCost - platinumDiscount);

  const overStockRow = rows.find((r) => r.quantity > r.variant.stock);
  const selectedPickup = pickupPoints.find((p) => p.id === pickupPointId);

  /* Баланс: unknown → «–», а не ложный ноль (профиль мог не догрузиться). */
  const balanceKnown = isAuthenticated && profile != null;
  const userPoints = balanceKnown ? (profile?.totalPoints ?? 0) : 0;

  /* Нехватка баллов — только когда остальные блокеры сняты (как в
     прежней версии): диагноз не должен прятать реальные проблемы. */
  const pointsShort =
    balanceKnown &&
    rows.length > 0 &&
    staleCount === 0 &&
    !overStockRow &&
    userPoints < grandTotal;

  /* Live-анонс пересчёта (§7): полный контекст, polite, без фокуса. */
  const announcement = `Позиций: ${rows.length}. Итого к списанию: ${grandTotal} ${pluralizePoints(grandTotal)}.`;

  /* Сводка для подтверждающего диалога оформления (pre-line в
     ConfirmDialog сохраняет переносы): состав → итог → точка выдачи. */
  const checkoutSummary = [
    `Позиции: ${rows.length} ${pluralizePositions(rows.length)} · ${totalQty} шт.`,
    `Будет списано: ${grandTotal.toLocaleString("ru-RU")} ${pluralizePoints(grandTotal)}`,
    balanceKnown
      ? `После списания останется: ${(userPoints - grandTotal).toLocaleString("ru-RU")} ${pluralizePoints(userPoints - grandTotal)}`
      : null,
    `Точка выдачи: ${selectedPickup?.name ?? "не выбрана"}`,
    "",
    "После оформления корзина очистится, заказ появится в разделе «Заказы» профиля.",
  ]
    .filter((line) => line != null)
    .join("\n");

  const pickupInvalid = submitErrors.some((e) => e.field === "pickup");

  /* ── Количество / удаление — подтверждение перед действием ──────── */

  const handleDecrease = (row) => {
    if (removing[row.variantId]) return;
    if (row.quantity <= 1) {
      /* минус на последней штуке = удаление позиции → confirm */
      setRemoveTarget(row);
      return;
    }
    setQuantity(row.variantId, row.quantity - 1);
  };

  const handleIncrease = (row) => {
    if (removing[row.variantId]) return;
    if (row.quantity >= row.variant.stock) return; /* кнопка уже disabled */
    /* остаток — страховочный потолок прямо в сторе (антиперекуп) */
    setQuantity(row.variantId, row.quantity + 1, row.variant.stock);
  };

  /**
   * Удаление позиции — С подтверждением (запрос владельца корзины):
   * ConfirmDialog → подтверждено → строка сворачивается на месте
   * (150ms), стор обновляется, undo «Вернуть» в тосте — вторая линия.
   */
  const confirmRemoveRow = () => {
    const row = removeTarget;
    if (!row || removing[row.variantId]) return;
    setRemoveTarget(null);
    setRemoving((m) => ({ ...m, [row.variantId]: true }));
    const item = cartItems.find((i) => i.variantId === row.variantId);
    const line = item ? { ...item } : null;
    window.setTimeout(() => {
      removeItem(row.variantId);
      setRemoving((m) => {
        const next = { ...m };
        delete next[row.variantId];
        return next;
      });
      if (line) {
        showToast({
          tone: "danger",
          title: "Позиция удалена",
          message: rowTitle(row),
          actionLabel: "Вернуть",
          onAction: () =>
            /* undo добавляет строку обратно (обратная анимация входа);
               merge с уже существующими строками делает стор */
            useCartStore.setState((s) => ({
              items: [...s.items, line],
            })),
        });
      }
    }, ROW_EXIT_MS);
  };

  /* ── Очистка корзины: массовое действие → confirm (§6) ───────────── */

  const confirmClear = () => {
    const snapshot = cartItems.map((i) => ({ ...i }));
    clearCart();
    setClearOpen(false);
    showToast({
      tone: "danger",
      title: "Корзина очищена",
      message: `${snapshot.length} ${pluralizePositions(snapshot.length)}`,
      actionLabel: "Вернуть",
      onAction: () => useCartStore.setState({ items: snapshot }),
    });
  };

  /* ── Checkout: confirm → списание; error-summary вместо модалки ── */

  const validateCheckout = () => {
    const errs = [];
    if (!online) {
      errs.push({
        field: "network",
        text: "Нет подключения к сети — проверьте интернет и попробуйте снова",
      });
    }
    if (!isAuthenticated) {
      errs.push({
        field: "auth",
        text: "Войдите в аккаунт, чтобы оформить заказ",
      });
    }
    if (staleCount > 0) {
      errs.push({
        field: "stale",
        text: "Часть товаров больше недоступна — обновите корзину",
      });
    }
    if (overStockRow) {
      errs.push({
        field: "stock",
        text: `«${overStockRow.product.name}»: в наличии ${overStockRow.variant.stock} шт., в корзине ${overStockRow.quantity} — уменьшите количество`,
      });
    }
    if (pickupPointId == null) {
      errs.push({ field: "pickup", text: "Выберите точку выдачи" });
    }
    if (pointsShort && pickupPointId != null) {
      errs.push({
        field: "points",
        text: `Не хватает ${(grandTotal - userPoints).toLocaleString("ru-RU")} ${pluralizePoints(grandTotal - userPoints)} — заработайте баллы на мероприятиях`,
      });
    }
    return errs;
  };

  const focusErrorSummary = () => {
    requestAnimationFrame(() => errorSummaryRef.current?.focus());
  };

  const handleCheckout = () => {
    if (submitting) return;
    const errs = validateCheckout();
    setSubmitErrors(errs);
    if (errs.length > 0) {
      focusErrorSummary();
      return;
    }
    /* Списание баллов обратимо только поддержкой — заказ подтверждается
       явным диалогом (запрос владельца): состав, итог, точка выдачи. */
    setCheckoutConfirmOpen(true);
  };

  const confirmCheckout = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      /* Э3/Э5: корзина ВАРИАНТОВ + ОБЯЗАТЕЛЬНАЯ точка выдачи; §6:
         ключ идемпотентности — повтор запроса не списывает баллы дважды. */
      const items = rows.map((r) => ({
        variantId: r.variantId,
        quantity: r.quantity,
      }));
      if (items.length === 0) throw new Error("Корзина пуста");

      const order = await apiRequest("/shop/checkout", {
        method: "POST",
        body: JSON.stringify({
          items,
          pickupPointId,
          idempotencyKey: getIdempotencyKey(),
        }),
      });

      clearCart();
      /* Тост-хост живёт вне React-дерева страницы — «Заказ оформлен»
         останется видимым и после перехода на страницу заказа. */
      showToast({
        tone: "success",
        title: "Заказ оформлен",
        message: `Баллы списаны: ${grandTotal.toLocaleString("ru-RU")} · ${selectedPickup?.name ?? "точка выдачи"}`,
      });
      await refreshProfile(); // профиль (баланс) — для кабинета
      await refreshUser(); // authStore — для шапки (багфикс фазы 4)
      navigate(`/profile/orders/${order.id}`);
    } catch (error) {
      logError("Ошибка при оформлении заказа:", error);
      setCheckoutConfirmOpen(false);
      setSubmitErrors([
        {
          field: "server",
          text:
            error?.message || "Не удалось оформить заказ — попробуйте ещё раз",
        },
      ]);
      focusErrorSummary();
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Рендер ──────────────────────────────────────────────────────── */

  return (
    <div className={styles.cartPage}>
      {/* Hero: ground + радиальные подсветки; заголовок ink-12 (не navy
          на чёрном), лид ≤52ch ink-11. */}
      <header className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.title}>Корзина</h1>
          <p className={styles.lead}>
            Проверьте состав заказа и точку выдачи — баллы спишутся после
            оформления.
          </p>
        </div>
        {!online && (
          <p className={styles.offline} role="status">
            <span className={styles.offlineDot} aria-hidden="true" />
            Офлайн
          </p>
        )}
      </header>

      {productsStatus === "loading" && <CartSkeletonView />}

      {productsStatus === "error" && (
        <section className={styles.panel} role="alert">
          <h2 className={styles.emptyTitle}>Не удалось загрузить каталог</h2>
          <p className={styles.emptyText}>
            Проверьте подключение к сети и попробуйте снова — содержимое корзины
            сохранится.
          </p>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={loadCatalog}
          >
            Повторить
          </button>
        </section>
      )}

      {productsStatus === "ready" && rows.length === 0 && staleCount === 0 && (
        <section className={styles.panel}>
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <CartIcon />
            </span>
            <h2 className={styles.emptyTitle}>Корзина пуста</h2>
            <p className={styles.emptyText}>
              Добавьте мерч или услуги ФОЦ из каталога — оплата идёт баллами
              программы лояльности.
            </p>
            <Link to="/shop" className={styles.primaryCta}>
              В каталог
            </Link>
          </div>
        </section>
      )}

      {productsStatus === "ready" && (rows.length > 0 || staleCount > 0) && (
        <div className={styles.layout}>
          {/* ── Панель позиций ─────────────────────────────────────── */}
          <section className={styles.panel} aria-label="Позиции заказа">
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                Позиции
                <span className={styles.count} role="status" aria-live="polite">
                  {rows.length} {pluralizePositions(rows.length)}
                  {rows.length !== totalQty ? ` · ${totalQty} шт.` : ""}
                </span>
              </h2>
              {rows.length > 0 && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => setClearOpen(true)}
                >
                  <TrashIcon />
                  Очистить корзину
                </button>
              )}
            </div>

            {staleCount > 0 && (
              <div className={styles.stale}>
                {staleCount}{" "}
                {staleCount === 1 ? "товар недоступен" : "товаров недоступны"}{" "}
                (продан или удалён из каталога) —{" "}
                <button
                  type="button"
                  className={styles.staleBtn}
                  onClick={() => syncWithCatalog(products)}
                >
                  обновить корзину
                </button>
              </div>
            )}

            {rows.map((row, index) => (
              <LiveShell
                key={row.variantId}
                removing={Boolean(removing[row.variantId])}
                delay={Math.min(index * 30, 450)} /* stagger ≤500ms §5 */
              >
                <RowView
                  row={row}
                  onDecrease={handleDecrease}
                  onIncrease={handleIncrease}
                  /* удаление — только через подтверждающий диалог */
                  onRemove={(r) => setRemoveTarget(r)}
                />
              </LiveShell>
            ))}

            {/* Инфо-заметка о фиксации варианта — на surface-well. */}
            <p className={styles.note}>
              Цвет и размер фиксируются при оформлении. Если размер не подойдёт
              — обмен мерча в течение 14 дней с биркой на точке выдачи.
            </p>
          </section>

          {/* ── Панель итогов (sticky на desktop) ──────────────────── */}
          <aside className={styles.summaryPanel} aria-label="Итоги заказа">
            <p className={styles.srOnly} role="status" aria-live="polite">
              {announcement}
            </p>

            {/* Баланс: success-пара §2.3; число — --color-accent-text
                (в dark — success-ink на success-tint), НЕ нейтраль. */}
            <div className={styles.balance}>
              <span className={styles.balanceLabel}>Ваш баланс</span>
              <span className={styles.balanceValue}>
                {balanceKnown ? userPoints.toLocaleString("ru-RU") : "–"}
                <span className={styles.balanceUnit}>
                  {balanceKnown ? pluralizePoints(userPoints) : "баллов"}
                </span>
              </span>
            </div>

            <div className={styles.line}>
              <span>Товары · {totalQty} шт.</span>
              <span className={styles.lineValue}>
                {totalPointsCost.toLocaleString("ru-RU")}{" "}
                {pluralizePoints(totalPointsCost)}
              </span>
            </div>

            {platinumDiscount > 0 && (
              <div className={styles.line}>
                <span>Скидка «Платиновый лев»</span>
                <span className={styles.lineValue}>
                  −{platinumDiscount} {pluralizePoints(platinumDiscount)}
                </span>
              </div>
            )}

            <div className={styles.line}>
              <span>Выдача</span>
              <span className={styles.lineValue}>0 {pluralizePoints(0)}</span>
            </div>

            {/* Итого — ink-12, НЕ зелёное (§1.2: цена — нейтральная). */}
            <div className={styles.total}>
              <span className={styles.totalLabel}>Итого к списанию</span>
              <span className={styles.totalValue}>
                {grandTotal.toLocaleString("ru-RU")}{" "}
                {pluralizePoints(grandTotal)}
              </span>
            </div>

            {balanceKnown && !pointsShort && rows.length > 0 && (
              <p className={styles.remaining}>
                После покупки останется:{" "}
                {(userPoints - grandTotal).toLocaleString("ru-RU")}{" "}
                {pluralizePoints(userPoints - grandTotal)}
              </p>
            )}

            {/* Error-summary (§6): НЕ модалка; focus на него; CTA связан
                через aria-describedby; поле-виновник помечен ниже. */}
            {submitErrors.length > 0 && (
              <div
                ref={errorSummaryRef}
                id={ERROR_ID}
                className={styles.errorSummary}
                role="alert"
                tabIndex={-1}
              >
                <p className={styles.errorTitle}>
                  Проверьте перед оформлением:
                </p>
                <ul className={styles.errorList}>
                  {submitErrors.map((e) => (
                    <li key={e.text}>{e.text}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              className={styles.primaryCta}
              onClick={handleCheckout}
              disabled={submitting}
              aria-describedby={submitErrors.length > 0 ? ERROR_ID : undefined}
            >
              {submitting && (
                <span className={styles.spinner} aria-hidden="true" />
              )}
              {submitting ? "Оформляем…" : "Оформить заказ"}
            </button>

            {/* Кнопка-путь при нехватке баллов (аудит §2): ghost-ссылка,
                не залитая плашка — primary на экране один. */}
            {pointsShort && (
              <Link to="/events" className={styles.earnLink}>
                Заработать баллы на мероприятиях
              </Link>
            )}

            {/* Точка выдачи: well-селект + secondary «Выбрать на карте». */}
            <div className={styles.pickup}>
              <label className={styles.pickupLabel} htmlFor="cart-pickup">
                Точка выдачи
              </label>
              {pickupPoints.length === 0 ? (
                <p className={styles.pickupEmpty}>
                  Не удалось загрузить точки выдачи — обновите страницу и
                  попробуйте ещё раз.
                </p>
              ) : (
                <>
                  <select
                    id="cart-pickup"
                    ref={pickupSelectRef}
                    className={`${styles.pickupSelect}${pickupInvalid ? ` ${styles.pickupInvalid}` : ""}`}
                    value={pickupPointId ?? ""}
                    onChange={(e) => {
                      setPickupPointId(Number(e.target.value));
                      /* ошибка снимается исправлением (§6) */
                      setSubmitErrors((prev) =>
                        prev.filter((x) => x.field !== "pickup"),
                      );
                    }}
                    aria-invalid={pickupInvalid || undefined}
                  >
                    {pickupPointId == null && (
                      <option value="" disabled>
                        Выберите точку
                      </option>
                    )}
                    {pickupPoints.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  {selectedPickup && (
                    <p className={styles.pickupAddr}>
                      {selectedPickup.address}
                      {(selectedPickup.hours || selectedPickup.contact) && (
                        <span className={styles.pickupMeta}>
                          {" · "}
                          {[selectedPickup.hours, selectedPickup.contact]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </p>
                  )}

                  <button
                    type="button"
                    className={styles.mapBtn}
                    onClick={() => setMapOpen(true)}
                  >
                    <PinIcon />
                    Выбрать на карте
                  </button>
                </>
              )}
            </div>

            <p className={styles.continue}>
              <Link to="/shop" className={styles.continueLink}>
                Продолжить покупки
              </Link>
            </p>
          </aside>
        </div>
      )}

      {/* Очистка корзины: массовое действие — confirm 460 с единственной
          красной solid (§2.7); undo — в тосте после применения. */}
      <ConfirmDialog
        isOpen={clearOpen}
        destructive
        title="Очистить корзину"
        message={`Удалить все позиции (${rows.length} ${pluralizePositions(rows.length)})? Сразу после очистки их можно вернуть кнопкой «Вернуть» в уведомлении.`}
        confirmText="Очистить корзину"
        cancelText="Отмена"
        onConfirm={confirmClear}
        onCancel={() => setClearOpen(false)}
      />

      {/* Удаление ОДНОЙ позиции (кнопка «Удалить» или минус на последней
          штуке) — подтверждающий диалог (запрос владельца корзины):
          destructive-вариант, та же красная solid §2.7. Undo в тосте —
          вторая линия обороны после подтверждения. */}
      <ConfirmDialog
        isOpen={Boolean(removeTarget)}
        destructive
        title="Удалить позицию"
        message={
          removeTarget
            ? `Удалить «${rowTitle(removeTarget)}» из корзины?\n\nПозицию можно вернуть кнопкой «Вернуть» в уведомлении.`
            : ""
        }
        confirmText="Удалить"
        cancelText="Оставить"
        onConfirm={confirmRemoveRow}
        onCancel={() => setRemoveTarget(null)}
      />

      {/* Оформление заказа — подтверждение перед списанием баллов
          (запрос владельца): полный состав — позиции, итог, остаток
          баланса, точка выдачи. Пока запрос в полёте (submitting) —
          isLoading: кнопки заблокированы, Esc/подложка не закрывают. */}
      <ConfirmDialog
        isOpen={checkoutConfirmOpen}
        title="Оформить заказ"
        message={checkoutSummary}
        confirmText="Оформить заказ"
        cancelText="Вернуться к корзине"
        isLoading={submitting}
        onConfirm={confirmCheckout}
        onCancel={() => setCheckoutConfirmOpen(false)}
      />

      {/* Выбор точки на схеме: Esc — без применения; фокус вернётся в
          селект (returnFocusRef). */}
      <MapModal
        isOpen={mapOpen}
        onClose={() => setMapOpen(false)}
        points={pickupPoints}
        selectedId={pickupPointId}
        onSelect={(id) => {
          setPickupPointId(id);
          setSubmitErrors((prev) => prev.filter((x) => x.field !== "pickup"));
        }}
        returnFocusRef={pickupSelectRef}
      />
    </div>
  );
}

export default CartPage;
