import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import styles from "./CartPage.module.css";
import useAuth from "../auth/useAuth";
import useAuthStore from "../auth/authStore";
import { useProfile } from "../Profile/useProfile";
import { CartSkeleton } from "../components/ui/Skeleton";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "../Shop/ProductGlyph";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import {
  ToastContainer,
  useNotifications,
} from "../components/ui/Notification";
import { error as logError } from "../lib/logger";
import { pluralizePoints, pluralizePositions } from "../lib/plural";
import {
  useCartStore,
  migrateLegacyCart,
  cartTotalCount,
} from "../Shop/cartStore";
import {
  isFocService,
  isPlatinumLevel,
  platinumUnit,
  discountPercentLabel,
} from "../Shop/discount";

/* ────────────────────────────────────────────────────────────────────────────
   ФИКС «диалог/тост рисуется полосой прямо в странице».

   Причина была в CSS, а не в ConfirmDialog: прошлая версия модуля содержала
   правило-«ковёр» `.cartPage > * { position: relative; z-index: 1 }`.
   ConfirmDialog и ToastContainer рендерятся ВНУТРИ .cartPage, и это правило
   перебивало их собственный `position: fixed` (одинаковая специфичность,
   но модуль грузится позже) — оверлей становился обычным блоком в потоке.
   Отсюда серая полоса на ширину контента вместо затемнения всего экрана.

   Лечение:
     • никаких селекторов по всем детям/всем потомкам .cartPage;
     • вся визуальная часть страницы обёрнута в .content, и только внутри
       неё живут фон, z-index и box-sizing;
     • ConfirmDialog ×3, ToastContainer и модалка карты — СИРОТЫ .content,
       прямые дети .cartPage, который не имеет transform/filter/contain,
       поэтому их position: fixed считается от вьюпорта, как задумано.

   Остальное поведение корзины сохранено: вариант фиксируется при добавлении,
   остаток в строках не показывается, удаление с подтверждением и возвратом,
   точка выдачи обязательна и выбирается в том числе на карте, скидка
   платины — видимая строка, checkout идемпотентен.
   ──────────────────────────────────────────────────────────────────────────── */

const FOC_SERVICES = "foc_services";
const num = (n) => Number(n || 0).toLocaleString("ru-RU");

const uuid4 = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

/** «Абонемент в бассейн (10 посещений)» → «10 посещений». */
const serviceMeta = (row) => {
  const m = row.product.name.match(/\(([^)]+)\)/);
  if (!m) return null;
  const v = m[1].trim();
  return /^(месяц|неделя|год|полгода|день)$/i.test(v) ? `на ${v}` : v;
};
const isServiceRow = (row) => row.product.categoryName === FOC_SERVICES;

const Icon = ({ name, size = 18 }) => {
  const d = {
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
    close: "M6 6l12 12M18 6 6 18",
    pin: "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
    target:
      "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v3M12 19v3M2 12h3M19 12h3",
    external:
      "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
    cart: "M3 4h2.3l2.2 12h11l2.3-9H6M9 20a1.5 1.5 0 1 0 0-.01M17 20a1.5 1.5 0 1 0 0-.01",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={styles.icon}
    >
      <path d={d[name] || d.close} />
    </svg>
  );
};

/* Условная схема города: подложка для выбора точки.
   Точный адрес и маршрут — в карточке точки и по ссылке в карты. */
function CityScheme({ points, selectedId, onPick }) {
  const blocks = useMemo(() => {
    let seed = 20261212;
    const rnd = () =>
      (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const out = [];
    for (let gx = 0; gx < 8; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const x = 40 + gx * 95;
        const y = 55 + gy * 92;
        if (y > 320 && x < 430) continue;
        if (x > 570 && y < 130) continue;
        out.push({
          x: +(x + rnd() * 10).toFixed(1),
          y: +(y + rnd() * 10).toFixed(1),
          w: +(46 + rnd() * 30).toFixed(1),
          h: +(38 + rnd() * 26).toFixed(1),
          soft: (gx + gy) % 2 === 0,
        });
      }
    }
    return out;
  }, []);

  const roads = [
    [0, 132, 800, 132],
    [0, 240, 800, 240],
    [0, 348, 800, 348],
    [176, 0, 176, 410],
    [376, 0, 376, 410],
    [596, 0, 596, 410],
  ];

  return (
    <svg
      viewBox="0 0 800 460"
      className={styles.scheme}
      role="img"
      aria-label="Схема расположения точек выдачи"
    >
      <rect width="800" height="460" fill="var(--c-gray-bg)" />
      <g className={styles.schemeLayer}>
        <path
          d="M0 392C150 364 250 428 420 402C560 380 660 432 800 404L800 460L0 460Z"
          fill="var(--c-blue-100)"
        />
        <path
          d="M0 392C150 364 250 428 420 402C560 380 660 432 800 404"
          fill="none"
          stroke="var(--c-line)"
          strokeWidth="3"
        />
        <rect
          x="570"
          y="18"
          width="212"
          height="104"
          rx="6"
          fill="var(--c-green-bg)"
        />
        <text
          x="640"
          y="76"
          fontSize="13"
          fontWeight="700"
          fill="var(--c-green-deep)"
        >
          Лагерный сад
        </text>
        {blocks.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx="3"
            fill={b.soft ? "var(--c-line-2)" : "var(--c-line)"}
          />
        ))}
        {roads.map(([a, b, c, d], i) => (
          <g key={i}>
            <path
              d={`M${a} ${b}L${c} ${d}`}
              stroke="var(--c-line)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <path
              d={`M${a} ${b}L${c} ${d}`}
              stroke="var(--c-blue-50)"
              strokeWidth="12"
              strokeLinecap="round"
            />
          </g>
        ))}
        <text
          x="14"
          y="126"
          fontSize="12"
          fontWeight="700"
          fill="var(--c-text-2)"
        >
          ул. Советская
        </text>
        <text
          x="14"
          y="234"
          fontSize="12"
          fontWeight="700"
          fill="var(--c-text-2)"
        >
          пр. Ленина
        </text>
        <text
          x="14"
          y="342"
          fontSize="12"
          fontWeight="700"
          fill="var(--c-text-2)"
        >
          ул. Карпова
        </text>
        <text
          x="118"
          y="438"
          fontSize="13"
          fontWeight="700"
          fill="var(--c-navy-700)"
        >
          р. Томь
        </text>

        {points.map((p, i) => {
          const x = 236 + i * 250;
          const y = 200 + (i % 2) * 96;
          const active = p.id === selectedId;
          return (
            <g
              key={p.id}
              className={`${styles.pin} ${active ? styles.pinOn : ""}`}
              tabIndex={0}
              role="button"
              aria-label={`${p.name}, ${p.address}`}
              onClick={() => onPick(p.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPick(p.id);
                }
              }}
            >
              <circle cx={x} cy={y} r="30" fill="transparent" />
              {active && (
                <circle
                  cx={x}
                  cy={y}
                  r="13"
                  fill="var(--c-green)"
                  opacity=".38"
                  className={styles.ping}
                />
              )}
              <g className={styles.pinBody}>
                <path
                  d={`M${x} ${y + 4} c-9-12-14-18-14-25a14 14 0 0 1 28 0c0 7-5 13-14 25z`}
                  fill={active ? "var(--c-navy)" : "var(--c-navy-700)"}
                  stroke="var(--c-blue-50)"
                  strokeWidth="2"
                />
                <circle cx={x} cy={y - 21} r="5" fill="var(--c-blue-50)" />
              </g>
              <text
                x={x + 18}
                y={y - 15}
                fontSize="12.5"
                fontWeight="800"
                fill="var(--c-navy-800)"
              >
                {p.name}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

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
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [itemsListRef] = useAutoAnimate();

  const { notifications, addNotification, removeNotification } =
    useNotifications();
  const [deleteDialog, setDeleteDialog] = useState({
    isOpen: false,
    variantId: null,
    title: "",
  });
  const [clearDialog, setClearDialog] = useState(false);
  const [checkoutDialog, setCheckoutDialog] = useState(null);
  const [undo, setUndo] = useState(null);

  const undoTimer = useRef(null);
  const idempotencyKeyRef = useRef(null);
  const mapRef = useRef(null);
  const mapBoxRef = useRef(null);
  const lastFocus = useRef(null);
  const panRef = useRef({ scale: 1, x: 0, y: 0, drag: false, sx: 0, sy: 0 });

  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { profile, refresh: refreshProfile } = useProfile();
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const userPoints = isAuthenticated ? (profile?.totalPoints ?? 0) : 0;

  const getKey = () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = uuid4();
    return idempotencyKeyRef.current;
  };

  useEffect(() => {
    migrateLegacyCart();
    let alive = true;
    (async () => {
      setProductsStatus("loading");
      try {
        const [items, points] = await Promise.all([
          apiRequest("/shop"),
          apiRequest("/shop/pickup-points").catch(() => []),
        ]);
        if (!alive) return;
        const list = Array.isArray(items) ? items : [];
        const pts = Array.isArray(points) ? points : [];
        setProducts(list);
        setPickupPoints(pts);
        setPickupPointId((prev) => prev ?? (pts.length ? pts[0].id : null));
        setProductsStatus("ready");
        if (syncWithCatalog(list) > 0) {
          addNotification(
            "Корзина обновлена",
            "Часть товаров изменилась — проверьте состав",
          );
        }
      } catch (e) {
        if (!alive) return;
        logError("Ошибка загрузки каталога:", e);
        setProductsStatus("error");
      }
    })();
    return () => {
      alive = false;
      if (undoTimer.current) clearTimeout(undoTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const staleCount = cartItems.length - rows.length;
  const totalQty = cartTotalCount(cartItems);
  const baseTotal = rows.reduce((s, r) => s + r.product.points * r.quantity, 0);
  const isPlatinum = isPlatinumLevel(profile);
  const platinumDiscount = isPlatinum
    ? rows
        .filter((r) => isFocService(r.product))
        .reduce(
          (s, r) =>
            s +
            (r.product.points - platinumUnit(r.product.points)) * r.quantity,
          0,
        )
    : 0;
  const grandTotal = Math.max(0, baseTotal - platinumDiscount);
  const overStockRow = rows.find((r) => r.quantity > r.variant.stock);
  const selectedPickup = pickupPoints.find((p) => p.id === pickupPointId);

  const hasOtherBlockers =
    !isAuthenticated ||
    staleCount > 0 ||
    Boolean(overStockRow) ||
    pickupPointId == null;
  const insufficient =
    isAuthenticated &&
    !hasOtherBlockers &&
    rows.length > 0 &&
    userPoints < grandTotal;
  const canAfford =
    isAuthenticated &&
    rows.length > 0 &&
    !hasOtherBlockers &&
    userPoints >= grandTotal;

  const blockerText = !isAuthenticated
    ? "Войдите, чтобы оформить заказ"
    : staleCount > 0
      ? "Часть позиций больше недоступна — обновите корзину"
      : overStockRow
        ? `«${overStockRow.product.name}»: доступно ${overStockRow.variant.stock}, в корзине ${overStockRow.quantity}`
        : pickupPointId == null
          ? "Выберите точку выдачи"
          : null;

  /* ── удаление с подтверждением и возвратом ── */
  const offerUndo = (snapshot, label) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ snapshot, label });
    undoTimer.current = setTimeout(() => setUndo(null), 6000);
  };
  const restoreUndo = () => {
    if (!undo) return;
    useCartStore.setState({ items: undo.snapshot });
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    addNotification("Возвращено", "Состав корзины восстановлен");
  };

  const askRemove = (row) =>
    setDeleteDialog({
      isOpen: true,
      variantId: row.variantId,
      title: row.product.name,
    });
  const confirmRemove = () => {
    const snapshot = cartItems.map((i) => ({ ...i }));
    removeItem(deleteDialog.variantId);
    setDeleteDialog({ isOpen: false, variantId: null, title: "" });
    offerUndo(snapshot, "Позиция удалена");
  };
  const confirmClear = () => {
    const snapshot = cartItems.map((i) => ({ ...i }));
    clearCart();
    setClearDialog(false);
    offerUndo(snapshot, "Корзина очищена");
  };

  const dec = (row) => {
    if (row.quantity <= 1) return askRemove(row);
    setQuantity(row.variantId, row.quantity - 1);
  };
  const inc = (row) => {
    if (row.quantity >= row.variant.stock) {
      addNotification(
        "Больше нет в наличии",
        `Доступно ${row.variant.stock} шт. этого варианта`,
        {
          variant: "error",
        },
      );
      return;
    }
    setQuantity(row.variantId, row.quantity + 1);
  };

  /* ── оформление ── */
  const handleCheckout = () => {
    if (!rows.length)
      return addNotification("Корзина пуста", "Добавьте товары из магазина");
    if (!isAuthenticated) return navigate("/dev-login");
    if (staleCount > 0)
      return addNotification(
        "Товары недоступны",
        "Обновите корзину и повторите",
        { variant: "error" },
      );
    if (overStockRow)
      return addNotification("Проверьте количество", blockerText, {
        variant: "error",
      });
    if (pickupPointId == null)
      return addNotification(
        "Выберите точку выдачи",
        "Заказ выдаётся лично в точке клуба",
      );
    if (userPoints < grandTotal)
      return addNotification(
        "Недостаточно баллов",
        `Не хватает ${num(grandTotal - userPoints)}`,
        {
          variant: "error",
        },
      );
    setCheckoutDialog({
      total: grandTotal,
      discount: platinumDiscount,
      after: userPoints - grandTotal,
      pickup: selectedPickup
        ? `${selectedPickup.name}, ${selectedPickup.address}`
        : "",
    });
  };

  const confirmCheckout = async () => {
    setCheckoutDialog(null);
    setCheckoutLoading(true);
    try {
      const items = rows.map((r) => ({
        variantId: r.variantId,
        quantity: r.quantity,
      }));
      if (!items.length) throw new Error("Корзина пуста");
      const order = await apiRequest("/shop/checkout", {
        method: "POST",
        body: JSON.stringify({
          items,
          pickupPointId,
          idempotencyKey: getKey(),
        }),
      });
      clearCart();
      idempotencyKeyRef.current = null;
      setUndo(null);
      addNotification(
        "Баллы списаны",
        "Заказ ждёт подтверждения — отменить можно до него",
      );
      await new Promise((r) => setTimeout(r, 2200));
      await refreshProfile();
      await refreshUser();
      navigate(`/profile/orders/${order.id}`);
    } catch (e) {
      logError("Ошибка при оформлении заказа:", e);
      addNotification("Ошибка оформления", e.message || "Попробуйте ещё раз", {
        variant: "error",
      });
    } finally {
      setCheckoutLoading(false);
    }
  };

  /* ── карта: панорама, зум, фокус-трап ── */
  const applyPan = useCallback((anim) => {
    const layer = mapBoxRef.current?.querySelector(`.${styles.schemeLayer}`);
    if (!layer) return;
    const p = panRef.current;
    layer.style.transition = anim
      ? "transform .22s cubic-bezier(.2,.7,.2,1)"
      : "none";
    layer.setAttribute(
      "transform",
      `translate(${p.x} ${p.y}) scale(${p.scale})`,
    );
  }, []);

  const zoom = useCallback(
    (f, anim = true) => {
      const p = panRef.current;
      const next = Math.min(3, Math.max(0.8, p.scale * f));
      const cx = 400;
      const cy = 230;
      p.x = cx - (cx - p.x) * (next / p.scale);
      p.y = cy - (cy - p.y) * (next / p.scale);
      p.scale = next;
      applyPan(anim);
    },
    [applyPan],
  );

  const openMap = () => {
    lastFocus.current = document.activeElement;
    panRef.current = { scale: 1, x: 0, y: 0, drag: false, sx: 0, sy: 0 };
    setMapOpen(true);
  };
  const closeMap = useCallback(() => {
    setMapOpen(false);
    lastFocus.current?.focus?.();
  }, []);

  useEffect(() => {
    if (!mapOpen) return undefined;
    document.body.style.overflow = "hidden";
    mapRef.current?.querySelector("button")?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") return closeMap();
      if (e.key !== "Tab") return;
      const f = [
        ...(mapRef.current?.querySelectorAll('button,[href],[tabindex="0"]') ??
          []),
      ].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mapOpen, closeMap]);

  useEffect(() => {
    const box = mapBoxRef.current;
    if (!mapOpen || !box) return undefined;
    const down = (e) => {
      if (
        e.target.closest(`.${styles.pin}`) ||
        e.target.closest(`.${styles.mapCtl}`)
      )
        return;
      const p = panRef.current;
      p.drag = true;
      p.sx = e.clientX - p.x;
      p.sy = e.clientY - p.y;
      box.classList.add(styles.dragging);
      box.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      const p = panRef.current;
      if (!p.drag) return;
      p.x = e.clientX - p.sx;
      p.y = e.clientY - p.sy;
      applyPan(false);
    };
    const up = (e) => {
      panRef.current.drag = false;
      box.classList.remove(styles.dragging);
      try {
        box.releasePointerCapture(e.pointerId);
      } catch {
        /* указатель уже отпущен */
      }
    };
    const wheel = (e) => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, false);
    };
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
    box.addEventListener("wheel", wheel, { passive: false });
    return () => {
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up);
      box.removeEventListener("pointercancel", up);
      box.removeEventListener("wheel", wheel);
    };
  }, [mapOpen, applyPan, zoom]);

  const pickPoint = (id) => {
    setPickupPointId(id);
    closeMap();
    const p = pickupPoints.find((x) => x.id === id);
    addNotification("Точка выдачи выбрана", p ? `${p.name}, ${p.address}` : "");
  };

  if (productsStatus === "loading") return <CartSkeleton />;

  const isEmpty = rows.length === 0 && staleCount === 0;

  return (
    <div className={styles.cartPage}>
      {/* Вся визуальная часть — внутри .content. Оверлеи рендерятся НИЖЕ,
          вне этой обёртки, чтобы ничто не перебивало их position: fixed. */}
      <div className={styles.content}>
        <header className={styles.head}>
          <h1 className={styles.title}>Корзина</h1>
          <p className={styles.subtitle}>
            Проверьте состав и точку выдачи перед оформлением
          </p>
        </header>

        {undo && (
          <div className={styles.undoBar} role="status">
            <span>{undo.label}</span>
            <button
              type="button"
              className={styles.undoBtn}
              onClick={restoreUndo}
            >
              Вернуть
            </button>
            <button
              type="button"
              className={styles.undoClose}
              onClick={() => setUndo(null)}
              aria-label="Скрыть"
            >
              <Icon name="close" size={14} />
            </button>
            <span className={styles.undoTimer} />
          </div>
        )}

        {isEmpty ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="cart" size={30} />
            </span>
            <h2>Корзина пуста</h2>
            <p>
              {productsStatus === "error"
                ? "Каталог не загрузился — проверьте, что работает бэкенд, и обновите страницу."
                : "Выберите товар, цвет и размер в каталоге — после добавления они фиксируются."}
            </p>
            <Link to="/shop" className={styles.btnQuiet}>
              В каталог
            </Link>
          </div>
        ) : (
          <div className={styles.layout}>
            <section className={styles.positions} aria-labelledby="pos-title">
              <div className={styles.posHead}>
                <h2 id="pos-title">
                  Позиции · {rows.length} {pluralizePositions(rows.length)}
                  {totalQty !== rows.length && (
                    <span className={styles.posUnits}>
                      всего {totalQty} шт.
                    </span>
                  )}
                </h2>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className={styles.linkBtn}
                    onClick={() => setClearDialog(true)}
                  >
                    Очистить
                  </button>
                )}
              </div>

              {staleCount > 0 && (
                <div className={styles.stale} role="alert">
                  <span>
                    {staleCount}{" "}
                    {staleCount === 1
                      ? "позиция недоступна"
                      : "позиций недоступны"}{" "}
                    — проданы или сняты с продажи.
                  </span>
                  <button
                    type="button"
                    onClick={() => syncWithCatalog(products)}
                  >
                    Обновить корзину
                  </button>
                </div>
              )}

              <div ref={itemsListRef}>
                {rows.map((row) => {
                  const service = isServiceRow(row);
                  const meta = service ? serviceMeta(row) : null;
                  const unit =
                    service && isPlatinum
                      ? platinumUnit(row.product.points)
                      : row.product.points;
                  const lineSum = unit * row.quantity;
                  const over = row.quantity > row.variant.stock;
                  return (
                    <article
                      key={row.variantId}
                      className={`${styles.line} ${over ? styles.lineOver : ""}`}
                    >
                      <div className={styles.media}>
                        <SafeImage
                          src={imageUrl(row.product.image)}
                          alt={row.product.name}
                          fallback={
                            <ProductGlyph
                              name={row.product.name}
                              colorHex={row.variant.colorHex ?? null}
                              size={78}
                            />
                          }
                        />
                      </div>

                      <div className={styles.info}>
                        <h3 className={styles.lineTitle}>{row.product.name}</h3>
                        <div className={styles.picked}>
                          {row.variant.colorName && (
                            <span className={styles.pickedChip}>
                              <i
                                className={styles.dot}
                                style={{
                                  background:
                                    row.variant.colorHex ?? "var(--c-line)",
                                }}
                              />
                              {row.variant.colorName}
                            </span>
                          )}
                          {row.variant.sizeCode &&
                            row.variant.sizeCode !== "none" && (
                              <span className={styles.pickedChip}>
                                Размер {row.variant.sizeName}
                              </span>
                            )}
                          {meta && (
                            <span className={styles.pickedChip}>{meta}</span>
                          )}
                        </div>
                        {over && (
                          <p className={styles.lineErr}>
                            Доступно {row.variant.stock} — уменьшите количество
                          </p>
                        )}
                      </div>

                      <div className={styles.controls}>
                        {!service && (
                          <div className={styles.qty}>
                            <button
                              type="button"
                              onClick={() => dec(row)}
                              aria-label={`Уменьшить количество: ${row.product.name}`}
                            >
                              −
                            </button>
                            <span className={styles.qtyValue}>
                              {row.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => inc(row)}
                              disabled={row.quantity >= row.variant.stock}
                              aria-label={`Увеличить количество: ${row.product.name}`}
                            >
                              +
                            </button>
                          </div>
                        )}
                        <div className={styles.price}>
                          {service && isPlatinum && (
                            <span className={styles.priceOld}>
                              {num(row.product.points * row.quantity)}
                            </span>
                          )}
                          <span className={styles.priceNow}>
                            {num(lineSum)}
                            <small>{pluralizePoints(lineSum)}</small>
                          </span>
                          {row.quantity > 1 && (
                            <span className={styles.priceUnit}>
                              {num(unit)} × {row.quantity}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className={styles.remove}
                          onClick={() => askRemove(row)}
                          aria-label={`Удалить: ${row.product.name}`}
                        >
                          <Icon name="trash" size={15} />
                          Удалить
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <p className={styles.ruleNote}>
                Цвет и размер выбираются в каталоге и здесь зафиксированы. Нужен
                другой вариант — удалите позицию и добавьте нужную.
              </p>
            </section>

            <aside className={styles.summary} aria-labelledby="sum-title">
              <div className={styles.balance}>
                <span className={styles.balanceLabel}>Ваш баланс</span>
                {isAuthenticated ? (
                  <span className={styles.balanceValue}>
                    {num(userPoints)}
                    <small>{pluralizePoints(userPoints)}</small>
                  </span>
                ) : (
                  <span className={styles.balanceGuest}>
                    Войдите, чтобы увидеть баланс
                  </span>
                )}
              </div>

              <h2 id="sum-title" className={styles.sumTitle}>
                Расчёт
              </h2>
              <div className={styles.rows}>
                <div className={styles.row}>
                  <span>Товары · {totalQty} шт.</span>
                  <b>{num(baseTotal)}</b>
                </div>
                {platinumDiscount > 0 && (
                  <div className={`${styles.row} ${styles.rowDiscount}`}>
                    <span>
                      Скидка «Платиновый лев» {discountPercentLabel()}
                    </span>
                    <b>−{num(platinumDiscount)}</b>
                  </div>
                )}
              </div>

              <div className={styles.divider} />

              <div className={styles.total}>
                <span>Итого к списанию</span>
                <b aria-live="polite">
                  {num(grandTotal)}
                  <small>{pluralizePoints(grandTotal)}</small>
                </b>
              </div>
              {isAuthenticated && (
                <p
                  className={`${styles.after} ${insufficient ? styles.afterShort : ""}`}
                >
                  {insufficient
                    ? `Не хватает ${num(grandTotal - userPoints)} ${pluralizePoints(grandTotal - userPoints)}`
                    : `После покупки останется ${num(Math.max(0, userPoints - grandTotal))} ${pluralizePoints(Math.max(0, userPoints - grandTotal))}`}
                </p>
              )}

              {blockerText && (
                <div className={styles.alertErr} role="alert">
                  {blockerText}
                </div>
              )}
              {insufficient && (
                <div className={styles.alertWarn} role="alert">
                  Баллы начисляются за участие в мероприятиях клуба.
                </div>
              )}

              <div className={styles.ctaWrap}>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={handleCheckout}
                  disabled={!canAfford || checkoutLoading}
                >
                  {checkoutLoading ? "Оформляем…" : "Оформить заказ"}
                </button>
                {insufficient && (
                  <Link to="/events" className={styles.btnSecond}>
                    Заработать баллы
                  </Link>
                )}
              </div>
              <p className={styles.moment}>
                Списываем при оформлении. Отмена — до подтверждения админом.
              </p>

              <div className={styles.pickup}>
                <span className={styles.pickupLabel}>Точка выдачи</span>
                {pickupPoints.length === 0 ? (
                  <p className={styles.pickupEmpty}>
                    Точки выдачи недоступны — проверьте бэкенд
                  </p>
                ) : (
                  <>
                    <div className={styles.selectWrap}>
                      <select
                        className={styles.select}
                        value={pickupPointId ?? ""}
                        onChange={(e) =>
                          setPickupPointId(
                            Number(e.target.value) || e.target.value,
                          )
                        }
                        aria-label="Точка выдачи"
                      >
                        {pickupPoints.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.pickupInfo}>
                      <b>{selectedPickup?.address}</b>
                      {[selectedPickup?.hours, selectedPickup?.contact]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    <button
                      type="button"
                      className={styles.mapBtn}
                      onClick={openMap}
                    >
                      <Icon name="map" size={16} />
                      Выбрать на карте
                    </button>
                  </>
                )}
              </div>

              <Link to="/shop" className={styles.continue}>
                Продолжить покупки
              </Link>
            </aside>
          </div>
        )}

        {!isEmpty && (
          <div className={styles.mobileBar}>
            <span className={styles.mobileTotal}>
              <small>Итого к списанию</small>
              <b>{num(grandTotal)}</b>
            </span>
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={handleCheckout}
              disabled={!canAfford || checkoutLoading}
            >
              {checkoutLoading ? "Оформляем…" : "Оформить"}
            </button>
          </div>
        )}
      </div>

      {/* ── Оверлеи: прямые дети .cartPage, вне .content ── */}
      {mapOpen && (
        <>
          <div className={styles.scrim} onClick={closeMap} />
          <div
            className={styles.mapModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-title"
            ref={mapRef}
          >
            <button
              type="button"
              className={styles.mapClose}
              onClick={closeMap}
              aria-label="Закрыть"
            >
              <Icon name="close" size={16} />
            </button>
            <h2 id="map-title">Точки выдачи в Томске</h2>
            <p className={styles.mapSub}>
              Выберите точку — она подставится в заказ. Схема условная: точный
              адрес и маршрут — в карточке точки.
            </p>
            <div className={styles.mapGrid}>
              <div className={styles.mapBox} ref={mapBoxRef}>
                <CityScheme
                  points={pickupPoints}
                  selectedId={pickupPointId}
                  onPick={pickPoint}
                />
                <div className={styles.mapCtl}>
                  <button
                    type="button"
                    onClick={() => zoom(1.25)}
                    aria-label="Приблизить"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => zoom(1 / 1.25)}
                    aria-label="Отдалить"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      panRef.current = {
                        ...panRef.current,
                        scale: 1,
                        x: 0,
                        y: 0,
                      };
                      applyPan(true);
                    }}
                    aria-label="Сбросить масштаб"
                  >
                    <Icon name="target" size={15} />
                  </button>
                </div>
                <span className={styles.mapHint}>
                  Перетащите схему · колесо — масштаб
                </span>
              </div>

              <div className={styles.pointList}>
                {pickupPoints.map((p) => {
                  const active = p.id === pickupPointId;
                  return (
                    <article
                      key={p.id}
                      className={`${styles.point} ${active ? styles.pointOn : ""}`}
                    >
                      <h3>{p.name}</h3>
                      <p className={styles.pointAddr}>
                        <Icon name="pin" size={15} />
                        {p.address}
                      </p>
                      {(p.hours || p.contact) && (
                        <p className={styles.pointMeta}>
                          {[p.hours, p.contact].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      <div className={styles.pointActions}>
                        <button
                          type="button"
                          className={active ? styles.btnQuiet : styles.btnPick}
                          onClick={() => pickPoint(p.id)}
                          disabled={active}
                        >
                          {active ? "Выбрана" : "Выбрать"}
                        </button>
                        <a
                          className={styles.btnQuiet}
                          href={`https://yandex.ru/maps/?text=${encodeURIComponent(`Томск, ${p.address}`)}`}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          <Icon name="external" size={14} />
                          Маршрут
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title="Удалить позицию?"
        message={`«${deleteDialog.title}» исчезнет из корзины. Вернуть её можно сразу после удаления.`}
        onConfirm={confirmRemove}
        onCancel={() =>
          setDeleteDialog({ isOpen: false, variantId: null, title: "" })
        }
        confirmText="Удалить"
        cancelText="Отмена"
      />
      <ConfirmDialog
        isOpen={clearDialog}
        title="Очистить корзину?"
        message={`Будет удалено ${rows.length} ${pluralizePositions(rows.length)}. Состав можно вернуть сразу после очистки.`}
        onConfirm={confirmClear}
        onCancel={() => setClearDialog(false)}
        confirmText="Очистить"
        cancelText="Отмена"
      />
      <ConfirmDialog
        isOpen={Boolean(checkoutDialog)}
        title="Подтверждение заказа"
        message={
          checkoutDialog
            ? `Списать ${num(checkoutDialog.total)} ${pluralizePoints(checkoutDialog.total)}?` +
              (checkoutDialog.discount > 0
                ? `\nСкидка «Платиновый лев»: −${num(checkoutDialog.discount)}`
                : "") +
              `\nВыдача: ${checkoutDialog.pickup}` +
              `\nОстаток баланса: ${num(checkoutDialog.after)} ${pluralizePoints(checkoutDialog.after)}`
            : ""
        }
        onConfirm={confirmCheckout}
        onCancel={() => setCheckoutDialog(null)}
        confirmText="Оформить"
        cancelText="Отмена"
      />

      <ToastContainer
        notifications={notifications}
        onClose={removeNotification}
      />
    </div>
  );
}

export default CartPage;
