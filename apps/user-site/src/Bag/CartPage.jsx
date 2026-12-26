/* CartPage.jsx — корзина по DESIGN.md v4.0.
   Ревизия по замечанию владельца:
   • блок «Точка выдачи» в сводке стоит ПЕРЕД кнопкой «Оформить заказ»:
     пользователь подтверждает, где забирает заказ, до списания баллов;
   • правая колонка больше не растягивается до конца страницы: layout
     снова align-items:start, сводка естественной высоты и sticky на
     десктопе (пустого «хвоста» под итогами нет);
   • блок «Ещё в каталоге» удалён полностью — корзина не витрина.
   Сохранено: карта на странице (PickupMap) + список точек с выбором
   радио-кнопками без нумерации (цифры 1 и 2 убраны по требованию владельца),
   пилюля баланса в шапке страницы, выбор позиций и массовое удаление,
   ввод количества, имя пункта без адреса, адрес один раз в мета-строке,
   часы приглушены, контакты — в подробностях. */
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
// Баг «бейдж приходит только после перезагрузки»: после успешного
// заказа бэкенд создаёт уведомление «Статус заказа изменён: Оформлен»,
// но до перехода на live-SSE фронт узнавал об этом только опросом/релодом.
// Мутация СВОИМИ руками → сразу тянем свежий список и бейдж (паттерн
// «крупных сайтов»: оптимистичный апдейт/рефетч сразу после ответа).
import useNotificationsStore from "../notifications/notificationsStore";
import { imageUrl } from "../config";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import PickupMap from "../components/ui/PickupMap";
import PageHead from "../components/layout/PageHead";
import BalancePlate from "../components/ui/BalancePlate";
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

const FOC_SERVICES = "foc_services";
const FOC_DISCOUNT_PERCENT = 10; // зеркало create-order.use-case (B-021)
const ROW_EXIT_MS = 150; // collapse 1fr→0fr (§5: exit короче enter)
const ERROR_ID = "cart-checkout-error";

const uuid4 = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

/* Имя пункта — только название; адрес живёт один раз в мета-строке.
   В сводке — только улица, без имени и без повтора города. */
const pointName = (p) => {
  const raw = String(p?.name ?? "").trim();
  const head = raw.split(",")[0].trim();
  return head || raw || "Точка выдачи";
};
const streetOf = (address) =>
  String(address ?? "")
    .replace(/^\s*г\.?\s*[^,]+,\s*/i, "")
    .trim();
const contactHref = (c) =>
  String(c).includes("@")
    ? `mailto:${c}`
    : `tel:${String(c).replace(/[^\d+]/g, "")}`;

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

const serviceMeta = (row) => {
  const m = row.product.name.match(/\(([^)]+)\)/);
  if (!m) return null;
  const v = m[1].trim();
  return /^(месяц|неделя|год|полгода|день)$/i.test(v) ? `на ${v}` : v;
};
const isServiceRow = (row) => row.product.categoryName === FOC_SERVICES;

const variantLine = (row, service, meta) => {
  if (service) return meta ? `${meta} · доступно` : "доступно";
  const bits = [];
  if (row.variant.colorName) bits.push(row.variant.colorName);
  if (row.variant.sizeCode && row.variant.sizeCode !== "none") {
    bits.push(`размер ${row.variant.sizeName}`);
  }
  return bits.length ? bits.join(" · ") : null;
};

/* ── Иконки ──────────────────────────────────────────────────────── */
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
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);
const InfoIcon = () => (
  <svg
    width="17"
    height="17"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </svg>
);

const EmptyCartArt = () => (
  <svg
    width="120"
    height="88"
    viewBox="0 0 120 88"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <g
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M32 26h56l-6 44a6 6 0 0 1-6 5H44a6 6 0 0 1-6-5l-6-44z" />
      <path d="M46 26v-6a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6v6" />
      <path d="M50 40l2 20M70 40l-2 20M60 40v20" opacity="0.55" />
    </g>
    <circle cx="98" cy="18" r="4" fill="var(--success-fill)" />
  </svg>
);

/* ── Ввод количества: text + inputMode numeric ───────────────────── */
const QtyInput = ({ row, onSetQty }) => {
  const [draft, setDraft] = useState(String(row.quantity));
  useEffect(() => setDraft(String(row.quantity)), [row.quantity]);
  const commit = () => {
    const n = parseInt(draft, 10);
    const clamped = Number.isFinite(n)
      ? Math.max(1, Math.min(row.variant.stock, n))
      : 1;
    setDraft(String(clamped));
    if (clamped !== row.quantity) onSetQty(row, clamped);
  };
  return (
    <input
      className={styles.stepInput}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={3}
      value={draft}
      aria-label={`Количество: ${row.product.name}`}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 3))}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          e.target.blur();
        }
      }}
    />
  );
};

/* ── Строка позиции ──────────────────────────────────────────────── */
const RowView = ({
  row,
  selected,
  onToggleSelect,
  onDecrease,
  onIncrease,
  onSetQty,
  onRemove,
}) => {
  const service = isServiceRow(row);
  const meta = service ? serviceMeta(row) : null;
  const variant = variantLine(row, service, meta);
  const overStock = !service && row.quantity > row.variant.stock;
  const atMax = !service && row.quantity >= row.variant.stock;
  return (
    <article className={styles.row}>
      <input
        type="checkbox"
        className={styles.selectBox}
        checked={selected}
        onChange={() => onToggleSelect(row.variantId)}
        aria-label={`Выбрать: ${rowTitle(row)}`}
      />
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
        {variant && <p className={styles.rowVariant}>{variant}</p>}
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
            <QtyInput row={row} onSetQty={onSetQty} />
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
        <div className={styles.rowPriceBox}>
          <p className={styles.rowPrice}>
            {formatPoints(row.product.points * row.quantity)}
          </p>
          {!service && (
            <p className={styles.rowPer}>
              {row.product.points.toLocaleString("ru-RU")}{" "}
              {pluralizePoints(row.product.points)}/шт.
            </p>
          )}
        </div>
        <button
          type="button"
          className={styles.remove}
          onClick={() => onRemove(row)}
          aria-label={`Удалить: ${rowTitle(row)}`}
        >
          <TrashIcon />
        </button>
      </div>
    </article>
  );
};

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
        <span className={`${styles.skel} ${styles.skelLine}`} />
        <span className={`${styles.skel} ${styles.skelLine}`} />
        <span className={`${styles.skel} ${styles.skelTotal}`} />
        <span className={`${styles.skel} ${styles.skelCta}`} />
      </aside>
    </div>
  </>
);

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
  const [hotPointId, setHotPointId] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [checkoutConfirmOpen, setCheckoutConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState({});
  const [submitErrors, setSubmitErrors] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const {
    profile,
    loading: profileLoading,
    refresh: refreshProfile,
  } = useProfile();
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const pickupSectionRef = useRef(null);
  const errorSummaryRef = useRef(null);
  const selectAllRef = useRef(null);
  const idempotencyKeyRef = useRef(null);
  const getIdempotencyKey = () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = uuid4();
    return idempotencyKeyRef.current;
  };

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
      setPickupPointId(
        (prev) =>
          prev ??
          (Array.isArray(points) && points.length ? points[0].id : null),
      );
      setProductsStatus("ready");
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

  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(rows.map((r) => r.variantId));
      const next = new Set();
      let changed = false;
      prev.forEach((id) => (ids.has(id) ? next.add(id) : (changed = true)));
      return changed ? next : prev;
    });
  }, [rows]);

  const allSelected =
    rows.length > 0 && rows.every((r) => selected.has(r.variantId));
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selected.size > 0 && !allSelected;
    }
  }, [selected, allSelected]);
  const toggleSelect = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected(
      allSelected ? new Set() : new Set(rows.map((r) => r.variantId)),
    );

  const staleCount = cartItems.length - rows.length;
  const totalQty = cartTotalCount(cartItems);
  const totalPointsCost = rows.reduce(
    (sum, r) => sum + (r.product ? r.product.points * r.quantity : 0),
    0,
  );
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
  const balanceKnown = isAuthenticated && profile != null;
  const userPoints = balanceKnown ? (profile?.totalPoints ?? 0) : 0;
  const pointsShort =
    balanceKnown &&
    rows.length > 0 &&
    staleCount === 0 &&
    !overStockRow &&
    userPoints < grandTotal;

  const announcement = `Позиций: ${rows.length}. Итого к списанию: ${grandTotal} ${pluralizePoints(grandTotal)}.`;
  const checkoutSummary = [
    `Позиции: ${rows.length} ${pluralizePositions(rows.length)} · ${totalQty} шт.`,
    `Будет списано: ${grandTotal.toLocaleString("ru-RU")} ${pluralizePoints(grandTotal)}`,
    balanceKnown
      ? `После списания останется: ${(userPoints - grandTotal).toLocaleString("ru-RU")} ${pluralizePoints(userPoints - grandTotal)}`
      : null,
    selectedPickup
      ? `Точка выдачи: ${pointName(selectedPickup)} · ${streetOf(selectedPickup.address)}`
      : "Точка выдачи: не выбрана",
    "",
    "После оформления корзина очистится, заказ появится в разделе «Заказы» профиля.",
  ]
    .filter((line) => line != null)
    .join("\n");
  const pickupInvalid = submitErrors.some((e) => e.field === "pickup");

  /* ── Количество / удаление ─────────────────────────────────────── */
  const handleDecrease = (row) => {
    if (removing[row.variantId]) return;
    if (row.quantity <= 1) {
      setRemoveTarget(row);
      return;
    }
    setQuantity(row.variantId, row.quantity - 1);
  };
  const handleIncrease = (row) => {
    if (removing[row.variantId]) return;
    if (row.quantity >= row.variant.stock) return;
    setQuantity(row.variantId, row.quantity + 1, row.variant.stock);
  };
  const handleSetQty = (row, v) => {
    if (removing[row.variantId]) return;
    setQuantity(row.variantId, v, row.variant.stock);
  };

  const confirmRemoveRow = () => {
    const row = removeTarget;
    if (!row || removing[row.variantId]) return;
    setRemoveTarget(null);
    setRemoving((m) => ({ ...m, [row.variantId]: true }));
    const item = cartItems.find((i) => i.variantId === row.variantId);
    const line = item ? { ...item } : null;
    window.setTimeout(() => {
      removeItem(row.variantId);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(row.variantId);
        return next;
      });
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
            useCartStore.setState((s) => ({
              items: s.items.some((i) => i.variantId === line.variantId)
                ? s.items
                : [...s.items, line],
            })),
        });
      }
    }, ROW_EXIT_MS);
  };

  const confirmBulkRemove = () => {
    const targets = rows.filter((r) => selected.has(r.variantId));
    if (!targets.length) return;
    setBulkConfirmOpen(false);
    const snapshot = cartItems
      .filter((i) => selected.has(i.variantId))
      .map((i) => ({ ...i }));
    setRemoving((m) => {
      const n = { ...m };
      targets.forEach((t) => (n[t.variantId] = true));
      return n;
    });
    window.setTimeout(() => {
      targets.forEach((t) => removeItem(t.variantId));
      setRemoving((m) => {
        const n = { ...m };
        targets.forEach((t) => delete n[t.variantId]);
        return n;
      });
      setSelected(new Set());
      showToast({
        tone: "danger",
        title: `Удалено ${snapshot.length} ${pluralizePositions(snapshot.length)}`,
        actionLabel: "Вернуть",
        onAction: () =>
          useCartStore.setState((s) => ({
            items: [
              ...s.items,
              ...snapshot.filter(
                (x) => !s.items.some((i) => i.variantId === x.variantId),
              ),
            ],
          })),
      });
    }, ROW_EXIT_MS);
  };

  /* ── Checkout ──────────────────────────────────────────────────── */
  const validateCheckout = () => {
    const errs = [];
    if (!online)
      errs.push({
        field: "network",
        text: "Нет подключения к сети — проверьте интернет и попробуйте снова",
      });
    if (!isAuthenticated)
      errs.push({
        field: "auth",
        text: "Войдите в аккаунт, чтобы оформить заказ",
      });
    if (staleCount > 0)
      errs.push({
        field: "stale",
        text: "Часть товаров больше недоступна — обновите корзину",
      });
    if (overStockRow)
      errs.push({
        field: "stock",
        text: `«${overStockRow.product.name}»: в наличии ${overStockRow.variant.stock} шт., в корзине ${overStockRow.quantity} — уменьшите количество`,
      });
    if (pickupPointId == null)
      errs.push({ field: "pickup", text: "Выберите точку выдачи" });
    if (pointsShort && pickupPointId != null)
      errs.push({
        field: "points",
        text: `Не хватает ${(grandTotal - userPoints).toLocaleString("ru-RU")} ${pluralizePoints(grandTotal - userPoints)} — заработайте баллы на мероприятиях`,
      });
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
    setCheckoutConfirmOpen(true);
  };
  const confirmCheckout = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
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
      setSelected(new Set());
      showToast({
        tone: "success",
        title: "Заказ оформлен",
        message: `Баллы списаны: ${grandTotal.toLocaleString("ru-RU")} · ${selectedPickup ? pointName(selectedPickup) : "точка выдачи"}`,
      });
      await refreshProfile();
      await refreshUser();
      // Живой бейдж уведомлений сразу после заказа — не ждём ни опроса,
      // ни перезагрузки (страховка на случай недоступного SSE: обычно
      // строка уже прилетела пушем раньше этого вызова).
      useNotificationsStore.getState().refresh();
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

  /* ── Точка выдачи ──────────────────────────────────────────────── */
  const handlePickupSelect = (id) => {
    setPickupPointId(id);
    setSubmitErrors((prev) => prev.filter((x) => x.field !== "pickup"));
  };
  const scrollToMap = (e) => {
    e.preventDefault();
    const section = pickupSectionRef.current;
    if (!section) return;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    section
      .querySelector('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  };

  return (
    <div className={styles.cartPage}>
      <PageHead
        title="Корзина"
        lead={
          rows.length > 0 || staleCount > 0
            ? "Проверьте состав заказа и точку выдачи — баллы спишутся после оформления."
            : "Здесь появятся выбранные товары из каталога."
        }
        aside={
          <>
            {!online && (
              <p className={styles.offline} role="status">
                <span className={styles.offlineDot} aria-hidden="true" />
                Офлайн
              </p>
            )}
            <BalancePlate
              points={userPoints}
              loading={isAuthenticated && profileLoading && !balanceKnown}
              isAuthenticated={isAuthenticated}
            />
          </>
        }
      />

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
            <span className={styles.emptyArt} aria-hidden="true">
              <EmptyCartArt />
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
          <div className={styles.mainCol}>
            <section className={styles.panel} aria-label="Позиции заказа">
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>
                  Позиции
                  <span
                    className={styles.count}
                    role="status"
                    aria-live="polite"
                  >
                    {rows.length} {pluralizePositions(rows.length)}
                    {rows.length !== totalQty ? ` · ${totalQty} шт.` : ""}
                  </span>
                </h2>
                {rows.length > 0 && (
                  <div className={styles.bulkBar}>
                    <label className={styles.selectAllLabel}>
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        className={styles.selectBox}
                        checked={allSelected}
                        onChange={toggleAll}
                      />
                      Выбрать все
                    </label>
                    <button
                      type="button"
                      className={styles.bulkDelete}
                      disabled={selected.size === 0}
                      onClick={() => setBulkConfirmOpen(true)}
                    >
                      <TrashIcon />
                      Удалить выбранные
                      {selected.size > 0 ? ` (${selected.size})` : ""}
                    </button>
                  </div>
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
                  delay={Math.min(index * 30, 450)}
                >
                  <RowView
                    row={row}
                    selected={selected.has(row.variantId)}
                    onToggleSelect={toggleSelect}
                    onDecrease={handleDecrease}
                    onIncrease={handleIncrease}
                    onSetQty={handleSetQty}
                    onRemove={(r) => setRemoveTarget(r)}
                  />
                </LiveShell>
              ))}

              <p className={styles.note}>
                <InfoIcon />
                <span>
                  Цвет и размер фиксируются при оформлении. Если размер не
                  подойдёт — обмен мерча в течение 14 дней с биркой на точке
                  выдачи.
                </span>
              </p>
            </section>

            {/* Точка выдачи: карта на странице + список точек. */}
            <section
              className={`${styles.panel} ${styles.pickupPanel}`}
              aria-label="Точка выдачи"
              ref={pickupSectionRef}
              id="cart-pickup"
            >
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>Точка выдачи</h2>
                <span className={styles.panelHint}>
                  заказ забираете лично — выберите, где удобнее
                </span>
              </div>

              {pickupPoints.length === 0 ? (
                <p className={styles.pickupEmpty}>
                  Не удалось загрузить точки выдачи — обновите страницу и
                  попробуйте ещё раз.
                </p>
              ) : (
                <>
                  <div className={styles.mapWrap}>
                    <PickupMap
                      points={pickupPoints}
                      selectedId={pickupPointId}
                      onSelect={handlePickupSelect}
                      hotId={hotPointId}
                    />
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Список точек выдачи"
                    className={`${styles.pointList}${pickupInvalid ? ` ${styles.pointListInvalid}` : ""}`}
                  >
                    {/* Список точек: радио-кнопки без нумерации (цифры 1 и 2
                        убраны по требованию владельца) — идентичность строки
                        задают имя и адрес, выбор читается по кольцу с точкой.
                        Нативный input[type=radio] в label-строке: стрелки
                        клавиатуры переключают точку, скринридер слышит
                        «выбрана»; hover/фокус строки подсвечивает пин на
                        карте. */}
                    {pickupPoints.map((p) => {
                      const isSelected = p.id === pickupPointId;
                      const hot = p.id === hotPointId;
                      const cls = [
                        styles.point,
                        isSelected ? styles.pointSelected : "",
                        hot && !isSelected ? styles.pointHot : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <div key={p.id} className={styles.pointItem}>
                          <label
                            className={cls}
                            onMouseEnter={() => setHotPointId(p.id)}
                            onMouseLeave={() => setHotPointId(null)}
                          >
                            <input
                              type="radio"
                              name="pickup-point"
                              className={styles.pointInput}
                              checked={isSelected}
                              onChange={() => handlePickupSelect(p.id)}
                              onFocus={() => setHotPointId(p.id)}
                              onBlur={() => setHotPointId(null)}
                            />
                            <span
                              className={styles.pointRadio}
                              aria-hidden="true"
                            />
                            <span className={styles.pointBody}>
                              <span className={styles.pointName}>
                                {pointName(p)}
                              </span>
                              <span className={styles.pointAddr}>
                                {p.address}
                                {p.hours && (
                                  <span className={styles.pointHours}>
                                    {" "}
                                    · {p.hours}
                                  </span>
                                )}
                              </span>
                            </span>
                            {isSelected && (
                              <span className={styles.pointNow}>Выбрана</span>
                            )}
                          </label>
                          {(p.contact || p.responsible) && (
                            <details className={styles.pointMore}>
                              <summary>Контакты</summary>
                              <div className={styles.pointContacts}>
                                {p.contact && (
                                  <a
                                    href={contactHref(p.contact)}
                                    className={styles.pointContactLink}
                                  >
                                    {p.contact}
                                  </a>
                                )}
                                {p.responsible && (
                                  <span className={styles.pointResponsible}>
                                    {p.responsible}
                                  </span>
                                )}
                              </div>
                            </details>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Сводка: естественная высота, sticky на десктопе.
              Точка выдачи — ДО кнопки оформления. */}
          <aside className={styles.summaryPanel} aria-label="Итоги заказа">
            <p className={styles.srOnly} role="status" aria-live="polite">
              {announcement}
            </p>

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

            {/* Точка выдачи — перед оформлением: только улица + часы. */}
            <div className={styles.pickupBlock}>
              <span className={styles.pickupLabel}>Точка выдачи</span>
              {selectedPickup ? (
                <p className={styles.pickupAddr}>
                  {streetOf(selectedPickup.address)}
                  {selectedPickup.hours && (
                    <span className={styles.pickupHours}>
                      {" "}
                      · {selectedPickup.hours}
                    </span>
                  )}
                </p>
              ) : (
                <p className={styles.pickupAddrMuted}>Точка не выбрана</p>
              )}
              <a
                href="#cart-pickup"
                className={styles.pickupShow}
                onClick={scrollToMap}
              >
                Показать на карте
              </a>
            </div>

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
            {pointsShort && (
              <Link to="/events" className={styles.earnLink}>
                Заработать баллы на мероприятиях
              </Link>
            )}

            <p className={styles.continue}>
              <Link to="/shop" className={styles.continueLink}>
                Продолжить покупки
              </Link>
            </p>
          </aside>
        </div>
      )}

      <ConfirmDialog
        isOpen={bulkConfirmOpen}
        destructive
        title="Удалить выбранные позиции"
        message={`Удалить ${selected.size} ${pluralizePositions(selected.size)} из корзины? Сразу после удаления их можно вернуть кнопкой «Вернуть» в уведомлении.`}
        confirmText="Удалить выбранные"
        cancelText="Отмена"
        onConfirm={confirmBulkRemove}
        onCancel={() => setBulkConfirmOpen(false)}
      />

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
    </div>
  );
}

export default CartPage;
