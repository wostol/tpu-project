import { useState, useEffect, useMemo, useRef } from "react";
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
// F-023: общий toast-компонент вместо локальной копии Notification.
import {
  ToastContainer,
  useNotifications,
} from "../components/ui/Notification";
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
// Единое правило скидки «Платинового льва» (шаг 1): один источник
// вместо локальных констант-зеркал.
import {
  isFocService,
  isPlatinumLevel,
  platinumUnit,
  discountPercentLabel,
} from "../Shop/discount";

/* ─── Страница корзины (аудит: экран подтверждения сделки, не «панель
   управления»). Правила аудита:
   • один факт — одно место: цена строки один раз (справа), баланс
     один раз (выводимая строка «Баланс после»), дублей нет;
   • «К оплате» — первое после состава, точка выдачи — компактный
     селект ПОСЛЕ суммы, без обещаний будущей карты;
   • при нехватке баллов — активная кнопка-путь «Заработать баллы»,
     а не disabled-кнопка с диагнозом (диагноз — в алерте);
   • скидка платины видимой строкой (превью; решение остаётся за
     сервером на checkout — B-021/FA.02.01);
   • услуга (ФОЦ): qty = 1 без степпера, «доступно» без «шт.»;
     мерч: степпер + «В наличии: N шт.»;
   • идемпотентность checkout: UUID-ключ — двойной клик не списывает
     баллы дважды (аудит §6). ───────────────────────────────────────── */

const FOC_SERVICES = "foc_services";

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

function CartPage() {
  const cartItems = useCartStore((s) => s.items);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const removeItem = useCartStore((s) => s.remove);
  const changeVariant = useCartStore((s) => s.changeVariant);
  const clearCart = useCartStore((s) => s.clear);
  const syncWithCatalog = useCartStore((s) => s.syncWithCatalog);

  const [products, setProducts] = useState([]);
  const [productsStatus, setProductsStatus] = useState("loading");
  const [pickupPoints, setPickupPoints] = useState([]);
  const [pickupPointId, setPickupPointId] = useState(null);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [itemsListRef] = useAutoAnimate();
  // F-023: toast из общего хука (раньше локальные state+компонент).
  const { notifications, addNotification, removeNotification } =
    useNotifications();
  const [deleteDialog, setDeleteDialog] = useState({
    isOpen: false,
    variantId: null,
  });
  const [checkoutDialog, setCheckoutDialog] = useState({
    isOpen: false,
    totalPointsCost: 0,
    discount: 0,
    remainingPoints: 0,
    pickupName: "",
  });
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { profile, refresh: refreshProfile } = useProfile();
  // Багфикс фазы 4: refreshUser раньше вызывался, но НЕ БЫЛ определён —
  // ReferenceError после успешного оформления заказа. Берём действие
  // из authStore (лёгкий GET /users без переключения loading).
  const refreshUser = useAuthStore((s) => s.refreshUser);

  const userPoints = isAuthenticated ? (profile?.totalPoints ?? 0) : 0;

  // Ключ идемпотентности checkout (§6): живёт до успешного оформления;
  // повтор запроса (двойной клик, ретрай после таймаута) возвращает
  // уже созданный заказ, не списывая баллы дважды.
  const idempotencyKeyRef = useRef(null);
  const getIdempotencyKey = () => {
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = uuid4();
    return idempotencyKeyRef.current;
  };

  useEffect(() => {
    migrateLegacyCart();

    const loadCatalog = async () => {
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
          addNotification(
            "Корзина обновлена",
            "Часть товаров изменилась — проверьте состав корзины",
          );
        }
      } catch (error) {
        logError("Ошибка загрузки каталога:", error);
        setProductsStatus("error");
      }
    };

    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  /* Товары, чей вариант исчез из каталога — просим удалить. */
  const staleCount = cartItems.length - rows.length;

  const totalQty = cartTotalCount(cartItems);
  const totalPointsCost = rows.reduce(
    (sum, r) => sum + (r.product ? r.product.points * r.quantity : 0),
    0,
  );

  /* Скидка платины — ПРЕВЬЮ зеркально серверу (create-order.use-case:
     по строке ФОЦ: unit = max(0, round(points × 0.9)); скидка строки =
     (points − unit) × qty). Финальное решение — на checkout.
     Шаг 1: правило живёт в Shop/discount.js — один источник для
     карточки, модалки и корзины. */
  const isPlatinum = isPlatinumLevel(profile);
  const platinumDiscount = isPlatinum
    ? rows
        .filter((r) => isFocService(r.product))
        .reduce(
          (sum, r) =>
            sum +
            (r.product.points - platinumUnit(r.product.points)) * r.quantity,
          0,
        )
    : 0;
  const grandTotal = Math.max(0, totalPointsCost - platinumDiscount);

  const unavailableCount = rows.filter((r) => !r.product).length;
  const overStockRow = rows.find((r) => r.quantity > r.variant.stock);
  const selectedPickup = pickupPoints.find((p) => p.id === pickupPointId);

  /* Блокеры оформления (кроме нехватки баллов): диагноз — в алерте,
     кнопка остаётся кнопкой («Оформить заказ»), без текста-диагноза. */
  const hasOtherBlockers =
    !isAuthenticated ||
    staleCount > 0 ||
    unavailableCount > 0 ||
    Boolean(overStockRow) ||
    pickupPointId == null;
  const insufficientPoints =
    isAuthenticated && !hasOtherBlockers && userPoints < grandTotal;
  const canAfford =
    isAuthenticated &&
    rows.length > 0 &&
    !hasOtherBlockers &&
    userPoints >= grandTotal;

  /* ─── Смена размера/цвета внутри строки (Р1, §3.5: размер-пожелание) ── */
  const sizesForRow = (row) => {
    const pool = (row.product.variants ?? []).filter(
      (v) => !v.colorId || v.colorId === row.variant.colorId,
    );
    return [...new Map(pool.map((v) => [v.sizeId, v])).values()];
  };

  const colorsForRow = (row) => [
    ...new Map(
      (row.product.variants ?? [])
        .filter((v) => v.colorId)
        .map((v) => [v.colorId, v]),
    ).values(),
  ];

  const handleSizeChange = (row, sizeId) => {
    const target = (row.product.variants ?? []).find(
      (v) =>
        v.sizeId === sizeId &&
        (!v.colorId || v.colorId === row.variant.colorId) &&
        v.stock > 0,
    );
    if (target && target.id !== row.variant.id) {
      changeVariant(row.variant.id, target.id, row.product.id);
    }
  };

  const handleColorChange = (row, colorId) => {
    if (colorId === row.variant.colorId) return;
    // Тот же размер в новом цвете; если нет — первый доступный размер цвета.
    const target =
      (row.product.variants ?? []).find(
        (v) => v.colorId === colorId && v.sizeId === row.variant.sizeId,
      ) ??
      (row.product.variants ?? []).find(
        (v) => v.colorId === colorId && v.stock > 0,
      );
    if (target && target.id !== row.variant.id) {
      changeVariant(row.variant.id, target.id, row.product.id);
    }
  };

  /* ─── Количество / удаление ────────────────────────────────────────── */
  const handleDecreaseQuantity = (variantId) => {
    const row = cartItems.find((i) => i.variantId === variantId);
    if (!row) return;
    if (row.quantity <= 1) {
      setDeleteDialog({ isOpen: true, variantId });
      return;
    }
    setQuantity(variantId, row.quantity - 1);
  };

  const handleIncreaseQuantity = (variantId) => {
    const row = rows.find((r) => r.variantId === variantId);
    if (!row) return;
    if (row.quantity >= row.variant.stock) {
      addNotification(
        "Больше нет в наличии",
        `На складе только ${row.variant.stock} шт. этого размера/цвета`,
        { variant: "error" },
      );
      return;
    }
    setQuantity(variantId, row.quantity + 1);
  };

  const confirmDeleteItem = () => {
    if (deleteDialog.variantId !== null) {
      removeItem(deleteDialog.variantId);
    }
    setDeleteDialog({ isOpen: false, variantId: null });
  };

  const cancelDeleteItem = () => {
    setDeleteDialog({ isOpen: false, variantId: null });
  };

  /* ─── Checkout (хотфикс Р0 + идемпотентность §6) ───────────────────── */
  const handleCheckout = () => {
    if (rows.length === 0) {
      // B-008: alert() → addNotification (не блокирует UI)
      addNotification("Корзина пуста", "Добавьте товары, чтобы оформить заказ");
      return;
    }

    if (!isAuthenticated) {
      addNotification(
        "Нужна авторизация",
        "Пожалуйста, авторизуйтесь для оформления заказа",
      );
      return;
    }

    if (staleCount > 0 || unavailableCount > 0) {
      addNotification(
        "Товары недоступны",
        "Часть товаров больше нет в каталоге. Удалите их из корзины.",
      );
      return;
    }

    if (overStockRow) {
      addNotification(
        "Проверьте количество",
        `«${overStockRow.product.name}»: в наличии ${overStockRow.variant.stock}, в корзине ${overStockRow.quantity}`,
        { variant: "error" },
      );
      return;
    }

    if (pickupPointId == null) {
      addNotification(
        "Выберите точку выдачи",
        "Заказ можно забрать на пр. Ленина, 30 или ул. Карпова, 4",
      );
      return;
    }

    if (userPoints < grandTotal) {
      const missingPoints = grandTotal - userPoints;
      addNotification(
        "Недостаточно баллов",
        `Нужно: ${grandTotal} · у вас: ${userPoints} · не хватает: ${missingPoints}`,
        { variant: "error" },
      );
      return;
    }

    setCheckoutDialog({
      isOpen: true,
      totalPointsCost: grandTotal,
      discount: platinumDiscount,
      remainingPoints: userPoints - grandTotal,
      pickupName: selectedPickup
        ? `${selectedPickup.name} (${selectedPickup.address})`
        : "",
    });
  };

  const confirmCheckout = async () => {
    setCheckoutLoading(true);
    setCheckoutDialog({
      isOpen: false,
      totalPointsCost: 0,
      discount: 0,
      remainingPoints: 0,
      pickupName: "",
    });

    try {
      // Р0/Э3/Э5: корзина ВАРИАНТОВ + ОБЯЗАТЕЛЬНАЯ точка выдачи.
      // §6: + ключ идемпотентности — повтор запроса (двойной клик,
      // ретрай после таймаута) не списывает баллы дважды.
      const items = rows.map((r) => ({
        variantId: r.variantId,
        quantity: r.quantity,
      }));
      if (items.length === 0) {
        throw new Error("Корзина пуста");
      }

      const order = await apiRequest("/shop/checkout", {
        method: "POST",
        body: JSON.stringify({
          items,
          pickupPointId,
          idempotencyKey: getIdempotencyKey(),
        }),
      });

      clearCart();
      // Шаг 6 (аудит): факт о списании говорит ЭКРАН, где произошло
      // действие. Списание баллов — при оформлении (create-order), не при
      // подтверждении админом; отмена возможна, пока заказ ждёт подтверждения.
      addNotification(
        "Баллы списаны",
        "Заказ ждёт подтверждения — отменить можно до него",
      );
      // Тост живёт на ЭТОЙ странице: даём 2.5 с прочитать его до
      // перехода на страницу заказа (иначе он умирает вместе с корзиной).
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await refreshProfile(); // обновляет useProfile (для профиля)
      await refreshUser(); // обновляет authStore (для Header) — багфикс фазы 4
      navigate(`/profile/orders/${order.id}`);
    } catch (error) {
      logError("Ошибка при оформлении заказа:", error);
      addNotification(
        "Ошибка оформления",
        error.message || "Попробуйте ещё раз",
        { variant: "error" },
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  const cancelCheckout = () => {
    setCheckoutDialog({
      isOpen: false,
      totalPointsCost: 0,
      discount: 0,
      remainingPoints: 0,
      pickupName: "",
    });
  };

  if (productsStatus === "loading") {
    return <CartSkeleton />;
  }

  const hasRealSizes = (row) =>
    (row.product.variants ?? []).some((v) => v.sizeCode !== "none");
  const rowColors = (row) => colorsForRow(row);

  /* Блокер (не баллы): одна строка-алерт над кнопкой. */
  const blockerText = !isAuthenticated
    ? "Нужна авторизация"
    : staleCount > 0 || unavailableCount > 0
      ? "Есть недоступные товары — обновите корзину"
      : overStockRow
        ? `Превышен остаток: «${overStockRow.product.name}»`
        : pickupPointId == null
          ? "Выберите точку выдачи"
          : null;

  return (
    <div className={styles.cartPage}>
      <div className={styles.cartHeader}>
        {/* Аудит: без пилюли баланса (один источник — «Баланс после» в
            итогах; шапку сайта балансом не нагружаем — решение владельца). */}
        <div>
          <h1 className={styles.cartTitle}>Корзина</h1>
          <p className={styles.cartSubtitle}>
            Проверьте состав и точку выдачи перед оформлением
          </p>
        </div>
      </div>

      {rows.length === 0 && staleCount === 0 ? (
        <div className={styles.cartEmpty}>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="currentColor">
            <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z" />
          </svg>
          <h3>Корзина пуста</h3>
          <p>Добавьте товары из магазина, чтобы они появились здесь</p>
          {productsStatus === "error" && (
            <p style={{ color: "#dc3545", marginTop: 8 }}>
              Каталог не загрузился — проверьте, что работает бэкенд
            </p>
          )}
          <Link to="/shop" className={styles.continueShopping}>
            В каталог
          </Link>
        </div>
      ) : (
        <div className={styles.cartContainer}>
          <div className={styles.cartItems} ref={itemsListRef}>
            {/* Позиции ≠ штуки (аудит): различаем явно. */}
            <h2>
              {rows.length === totalQty
                ? `Позиции · ${rows.length} ${pluralizePositions(rows.length)}`
                : `Позиции: ${rows.length} · всего ${totalQty} шт.`}
            </h2>

            {staleCount > 0 && (
              <div className={styles.staleNote}>
                {staleCount}{" "}
                {staleCount === 1 ? "товар недоступен" : "товаров недоступны"}{" "}
                (продан или удалён из каталога) —{" "}
                <button
                  className={styles.staleClearBtn}
                  onClick={() => syncWithCatalog(products)}
                >
                  обновить корзину
                </button>
              </div>
            )}

            {rows.map((row) => {
              const sizes = sizesForRow(row);
              const colors = rowColors(row);
              const maxStock = row.variant.stock;
              const service = isServiceRow(row);
              const meta = service ? serviceMeta(row) : null;
              return (
                <div key={row.variantId} className={styles.cartItem}>
                  {/* Глиф/фото 56px на светлом фоне — как в каталоге. */}
                  <div className={styles.cartItemImage}>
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
                  <div className={styles.cartItemDetails}>
                    <h3 className={styles.cartItemTitle}>{rowTitle(row)}</h3>

                    {/* Meta-строка: услуга — фактура («10 посещений ·
                        доступно», БЕЗ «шт.» и числа 999); мерч — чипы
                        размера-пожелания и цвета (§3.5) + остаток в шт. */}
                    {service ? (
                      <p className={styles.cartItemMeta}>
                        {meta ? `${meta} · ` : ""}доступно
                      </p>
                    ) : (
                      <>
                        {hasRealSizes(row) && sizes.length > 1 && (
                          <div className={styles.variantGroup}>
                            <span className={styles.variantLabel}>Размер</span>
                            <div className={styles.variantChips}>
                              {(row.product.variants ?? []).map((v) => {
                                const inColor =
                                  !v.colorId ||
                                  v.colorId === row.variant.colorId;
                                if (!inColor) return null;
                                const active = v.sizeId === row.variant.sizeId;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    disabled={v.stock === 0}
                                    className={`${styles.variantChip} ${
                                      active ? styles.variantChipActive : ""
                                    } ${v.stock === 0 ? styles.variantChipOff : ""}`}
                                    onClick={() =>
                                      handleSizeChange(row, v.sizeId)
                                    }
                                    title={
                                      v.stock === 0
                                        ? "Нет в наличии"
                                        : `В наличии: ${v.stock}`
                                    }
                                  >
                                    {v.sizeName}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {colors.length > 1 && (
                          <div className={styles.variantGroup}>
                            <span className={styles.variantLabel}>Цвет</span>
                            <div className={styles.variantChips}>
                              {colors.map((c) => (
                                <button
                                  key={c.colorId}
                                  type="button"
                                  className={`${styles.variantChip} ${
                                    row.variant.colorId === c.colorId
                                      ? styles.variantChipActive
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleColorChange(row, c.colorId)
                                  }
                                >
                                  <span
                                    className={styles.variantColorDot}
                                    style={{ background: c.colorHex ?? "#ccc" }}
                                  />
                                  {c.colorName}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <span
                          className={
                            maxStock >= row.quantity
                              ? styles.stockOk
                              : styles.stockWarn
                          }
                        >
                          {maxStock >= row.quantity
                            ? `Осталось ${maxStock}`
                            : `Осталось только ${maxStock} — уменьшите количество`}
                        </span>
                      </>
                    )}
                  </div>

                  <div className={styles.cartItemActions}>
                    {/* Степпер — только мерч (услуга: qty = 1, §2). */}
                    {!service && (
                      <div className={styles.cartQuantity}>
                        <button
                          className={styles.quantityBtn}
                          onClick={() => handleDecreaseQuantity(row.variantId)}
                          aria-label="Уменьшить количество"
                        >
                          −
                        </button>
                        <span className={styles.quantityValue}>
                          {row.quantity}
                        </span>
                        <button
                          className={styles.quantityBtn}
                          onClick={() => handleIncreaseQuantity(row.variantId)}
                          aria-label="Увеличить количество"
                        >
                          +
                        </button>
                      </div>
                    )}

                    {/* Одна цена строки (справа) — без дубля в степпере
                        и без розничной строки. Скидка — на строке цены ФОЦ
                        (шаг 1): платина — зачёркнутая база + итог +
                        «применён»; неплатина — база + чип-обещание. */}
                    <div className={styles.cartItemTotalWrap}>
                      {service && isPlatinum ? (
                        <>
                          <span className={styles.cartItemTotalStruck}>
                            {formatPoints(row.product.points * row.quantity)}
                          </span>
                          <span className={styles.cartItemTotal}>
                            {formatPoints(
                              platinumUnit(row.product.points) * row.quantity,
                            )}
                          </span>
                          <span className={styles.discountChipApplied}>
                            {discountPercentLabel()} применён
                          </span>
                        </>
                      ) : (
                        <span className={styles.cartItemTotal}>
                          {formatPoints(row.product.points * row.quantity)}
                        </span>
                      )}
                      {service && !isPlatinum && (
                        <span className={styles.discountChipPromise}>
                          {discountPercentLabel()} для Платинового льва
                        </span>
                      )}
                    </div>

                    {/* «Убрать» — иконкой, серым: удаление строки не
                        требует тревоги (аудит). */}
                    <button
                      className={styles.removeBtn}
                      onClick={() => removeItem(row.variantId)}
                      aria-label={`Убрать: ${rowTitle(row)}`}
                      title="Убрать из корзины"
                    >
                      <svg
                        width={18}
                        height={18}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.8}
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
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ИТОГИ (sticky): «сколько плачу» — первым, точка выдачи —
              компактным селектом ПОСЛЕ кнопки (аудит §3). */}
          <div className={styles.cartSummary}>
            <div className={styles.cartSummaryItem}>
              <span className={styles.summaryLabel}>
                Товары · {totalQty} шт.
              </span>
              <span className={styles.summaryValue}>
                {totalPointsCost} {pluralizePoints(totalPointsCost)}
              </span>
            </div>

            {/* Скидка платины — видимой строкой (превью; сервер
                пересчитает на checkout — B-021). */}
            {platinumDiscount > 0 && (
              <div
                className={`${styles.cartSummaryItem} ${styles.discountRow}`}
              >
                <span className={styles.summaryLabel}>
                  Скидка Платиновый лев
                </span>
                <span className={styles.summaryValue}>
                  −{platinumDiscount} {pluralizePoints(platinumDiscount)}
                </span>
              </div>
            )}

            <div className={styles.cartSummaryItem}>
              <span className={styles.summaryLabel}>Выдача</span>
              {/* «Бесплатно» лжёт: денег нет, баллы — единственная валюта. */}
              <span className={styles.summaryValue}>
                0 {pluralizePoints(0)}
              </span>
            </div>

            <div className={styles.totalDivider} aria-hidden="true" />

            <div className={`${styles.cartSummaryItem} ${styles.totalRow}`}>
              {/* Шаг 6 (аудит): «Итого к списанию» — сумма и момент в одном
                  месте; «спишем при оформлении» — ниже, у кнопки. */}
              <span className={styles.summaryLabel}>Итого к списанию</span>
              <span className={styles.summaryValue}>
                {grandTotal} {pluralizePoints(grandTotal)}
              </span>
            </div>

            {/* Тихая строка (шаг 1): «ваш баланс N · после покупки M» —
              выводимая строка, не второй источник. */}
            {canAfford && (
              <p className={styles.balanceAfter}>
                Ваш баланс: {userPoints} {pluralizePoints(userPoints)} · после
                покупки: {userPoints - grandTotal}{" "}
                {pluralizePoints(userPoints - grandTotal)}
              </p>
            )}

            {/* Диагноз — в алерте; кнопка — всегда глагол действия. */}
            {insufficientPoints && (
              <div className={styles.insufficientAlert} role="alert">
                Не хватает {grandTotal - userPoints}{" "}
                {pluralizePoints(grandTotal - userPoints)}
              </div>
            )}
            {blockerText && (
              <div className={styles.blockerAlert} role="alert">
                {blockerText}
              </div>
            )}

            {insufficientPoints ? (
              /* Кнопка-путь вместо disabled-диагноза (аудит §2). */
              <Link to="/events" className={styles.earnBtn}>
                Заработать баллы
              </Link>
            ) : (
              <button
                className={`${styles.checkoutBtn} ${
                  !canAfford || checkoutLoading ? styles.disabled : ""
                }`}
                onClick={handleCheckout}
                disabled={!canAfford || checkoutLoading}
              >
                {checkoutLoading ? "Оформление…" : "Оформить заказ"}
              </button>
            )}

            {canAfford && (
              <p className={styles.checkoutHint}>
                Спишем при оформлении
                {selectedPickup ? ` · заберёте: ${selectedPickup.name}` : ""}
              </p>
            )}

            {/* Точка выдачи — компактный селект (данные справочника
                Э5/D17: адрес · часы · контакт), детали — по клику.
                Без строки-извинения про будущую карту. */}
            <div className={styles.pickupCompact}>
              <span className={styles.pickupCompactLabel}>Точка выдачи</span>
              {pickupPoints.length === 0 ? (
                <p className={styles.pickupEmpty}>
                  Точки выдачи недоступны — проверьте бэкенд
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.pickupSelect}
                    onClick={() => setPickupOpen((o) => !o)}
                    aria-expanded={pickupOpen}
                    aria-haspopup="listbox"
                    aria-label="Точка выдачи"
                  >
                    <span className={styles.pickupSelectName}>
                      {selectedPickup
                        ? `${selectedPickup.name}, ${selectedPickup.address}`
                        : "Выберите точку"}
                    </span>
                    <svg
                      className={`${styles.pickupChevron} ${
                        pickupOpen ? styles.pickupChevronUp : ""
                      }`}
                      width={16}
                      height={16}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>

                  {selectedPickup && (
                    <p className={styles.pickupSummaryLine}>
                      {[selectedPickup.hours, selectedPickup.contact]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}

                  {pickupOpen && (
                    <div className={styles.pickupOptions} role="listbox">
                      {pickupPoints.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          aria-selected={pickupPointId === p.id}
                          className={`${styles.pickupOptionBtn} ${
                            pickupPointId === p.id
                              ? styles.pickupOptionActive
                              : ""
                          }`}
                          onClick={() => {
                            setPickupPointId(p.id);
                            setPickupOpen(false);
                          }}
                        >
                          <span className={styles.pickupOptionName}>
                            {p.name}
                          </span>
                          <span className={styles.pickupOptionAddr}>
                            {p.address}
                            {p.hours ? ` · ${p.hours}` : ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className={styles.cartActions}>
              <Link to="/shop" className={styles.continueLink}>
                ← Продолжить покупки
              </Link>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title="Удаление товара"
        message="Удалить выбранный товар? Отменить действие будет невозможно."
        onConfirm={confirmDeleteItem}
        onCancel={cancelDeleteItem}
        confirmText="Удалить"
        cancelText="Отмена"
      />
      <ConfirmDialog
        isOpen={checkoutDialog.isOpen}
        title="Подтверждение оплаты"
        message={`Оформить заказ на ${checkoutDialog.totalPointsCost} ${pluralizePoints(
          checkoutDialog.totalPointsCost,
        )}?${
          checkoutDialog.discount > 0
            ? `\nСкидка Платиновый лев: −${checkoutDialog.discount} ${pluralizePoints(
                checkoutDialog.discount,
              )}`
            : ""
        }\nТочка выдачи: ${checkoutDialog.pickupName}\nПосле оплаты у вас останется: ${
          checkoutDialog.remainingPoints
        } ${pluralizePoints(checkoutDialog.remainingPoints)}`}
        onConfirm={confirmCheckout}
        onCancel={cancelCheckout}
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
