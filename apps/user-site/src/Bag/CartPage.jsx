import { useState, useEffect, useMemo } from "react";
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
import { formatPoints, pluralizePoints } from "../lib/plural";
import {
  useCartStore,
  migrateLegacyCart,
  cartTotalCount,
} from "../Shop/cartStore";

/* ─── Страница корзины (Э3/Р1 + хотфикс оплаты Р0) ───────────────────── */
// Хотфикс Р0 (причина «заказ нельзя оплатить — пишет ошибку»): бэкенд после
// обновления БД ждёт на POST /shop/checkout корзину ВАРИАНТОВ и точку
// выдачи: { items: [{ variantId, quantity }], pickupPointId }. Старый фронт
// слал { items: [{ productId, quantity }] } без точки выдачи — валидация
// DTO отклоняла запрос. Теперь корзина хранит варианты (размер × цвет),
// точка выдачи (Ленина 30 / Карпова 4) выбирается до подтверждения.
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

  const totalPointsCost = rows.reduce(
    (sum, r) => sum + (r.product ? r.product.points * r.quantity : 0),
    0,
  );
  const unavailableCount = rows.filter((r) => !r.product).length;
  const overStockRow = rows.find((r) => r.quantity > r.variant.stock);
  const selectedPickup = pickupPoints.find((p) => p.id === pickupPointId);
  const canAfford =
    isAuthenticated &&
    rows.length > 0 &&
    staleCount === 0 &&
    unavailableCount === 0 &&
    !overStockRow &&
    pickupPointId != null &&
    userPoints >= totalPointsCost;

  /* ─── Смена размера/цвета внутри строки (Р1) ──────────────────────── */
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

  /* ─── Checkout (хотфикс Р0: новый контракт API) ───────────────────── */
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

    if (userPoints < totalPointsCost) {
      const missingPoints = totalPointsCost - userPoints;
      addNotification(
        "Недостаточно баллов",
        `Нужно: ${totalPointsCost} · у вас: ${userPoints} · не хватает: ${missingPoints}`,
        { variant: "error" },
      );
      return;
    }

    setCheckoutDialog({
      isOpen: true,
      totalPointsCost,
      remainingPoints: userPoints - totalPointsCost,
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
      remainingPoints: 0,
      pickupName: "",
    });

    try {
      // Р0/Э3/Э5: корзина ВАРИАНТОВ + ОБЯЗАТЕЛЬНАЯ точка выдачи.
      const items = rows.map((r) => ({
        variantId: r.variantId,
        quantity: r.quantity,
      }));
      if (items.length === 0) {
        throw new Error("Корзина пуста");
      }

      const order = await apiRequest("/shop/checkout", {
        method: "POST",
        body: JSON.stringify({ items, pickupPointId }),
      });

      clearCart();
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

  return (
    <div className={styles.cartPage}>
      <div className={styles.cartHeader}>
        <div>
          <h1 className={styles.cartTitle}>Корзина</h1>
          <p className={styles.cartSubtitle}>
            Управляйте выбранными товарами и оформляйте заказ за баллы
          </p>
        </div>
        <div className={styles.userPointsDisplay}>
          <div className={styles.pointsInfo}>
            <span className={styles.pointsLabel}>Ваш баланс</span>
            <span className={styles.pointsValue}>{userPoints} баллов</span>
          </div>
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
            Перейти в магазин
          </Link>
        </div>
      ) : (
        <div className={styles.cartContainer}>
          <div className={styles.cartItems} ref={itemsListRef}>
            <h2>Товары ({cartTotalCount(cartItems)} шт.)</h2>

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
              return (
                <div key={row.variantId} className={styles.cartItem}>
                  <div className={styles.cartItemImage}>
                    <SafeImage
                      src={imageUrl(row.product.image)}
                      alt={row.product.name}
                      fallback={
                        <ProductGlyph
                          name={row.product.name}
                          colorHex={row.variant.colorHex ?? null}
                          size={72}
                        />
                      }
                    />
                  </div>
                  <div className={styles.cartItemDetails}>
                    <h3 className={styles.cartItemTitle}>{row.product.name}</h3>
                    <p className={styles.cartItemDescription}>
                      {row.product.description}
                    </p>

                    {/* Р1: выбор размера (и цвета) прямо в корзине */}
                    {hasRealSizes(row) && sizes.length > 1 && (
                      <div className={styles.variantGroup}>
                        <span className={styles.variantLabel}>Размер</span>
                        <div className={styles.variantChips}>
                          {(row.product.variants ?? []).map((v) => {
                            const inColor =
                              !v.colorId || v.colorId === row.variant.colorId;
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
                                onClick={() => handleSizeChange(row, v.sizeId)}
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
                              onClick={() => handleColorChange(row, c.colorId)}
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

                    <div className={styles.cartItemInfo}>
                      <div className={styles.cartItemPrice}>
                        <span className={styles.pointsPrice}>
                          {formatPoints(row.product.points)}
                        </span>
                        {row.product.price && (
                          <span className={styles.originalPrice}>
                            ~{row.product.price.toLocaleString("ru-RU")}₽
                          </span>
                        )}
                      </div>
                      <span
                        className={
                          maxStock >= row.quantity
                            ? styles.stockOk
                            : styles.stockWarn
                        }
                      >
                        {maxStock >= row.quantity
                          ? `В наличии: ${maxStock} шт.`
                          : `В наличии только ${maxStock} шт.`}
                      </span>
                    </div>
                  </div>
                  <div className={styles.cartItemActions}>
                    <div className={styles.cartQuantity}>
                      <button
                        className={styles.quantityBtn}
                        onClick={() => handleDecreaseQuantity(row.variantId)}
                      >
                        -
                      </button>
                      <span className={styles.quantityValue}>
                        {row.quantity}
                      </span>
                      <button
                        className={styles.quantityBtn}
                        onClick={() => handleIncreaseQuantity(row.variantId)}
                      >
                        +
                      </button>
                    </div>
                    <div className={styles.cartItemTotal}>
                      {formatPoints(row.product.points * row.quantity)}
                    </div>
                    <button
                      className={styles.removeBtn}
                      onClick={() => removeItem(row.variantId)}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.cartSummary}>
            <h2>Итого</h2>

            <div className={styles.cartSummaryItem}>
              <span className={styles.summaryLabel}>
                Товары ({cartTotalCount(cartItems)} шт.)
              </span>
              <span className={styles.summaryValue}>
                {totalPointsCost} баллов
              </span>
            </div>

            <div className={styles.cartSummaryItem}>
              <span className={styles.summaryLabel}>Выдача</span>
              <span className={styles.summaryValue}>Бесплатно</span>
            </div>

            {/* Р1: выбор точки выдачи (Ленина 30 / Карпова 4) — обязателен */}
            <div className={styles.pickupGroup}>
              <span className={styles.summaryLabel}>
                Точка выдачи (г. Томск)
              </span>
              {pickupPoints.length === 0 ? (
                <p className={styles.pickupEmpty}>
                  Точки выдачи недоступны — проверьте бэкенд
                </p>
              ) : (
                <div className={styles.pickupList}>
                  {pickupPoints.map((p) => (
                    <label
                      key={p.id}
                      className={`${styles.pickupOption} ${
                        pickupPointId === p.id ? styles.pickupOptionActive : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="pickupPoint"
                        value={p.id}
                        checked={pickupPointId === p.id}
                        onChange={() => setPickupPointId(p.id)}
                      />
                      <span className={styles.pickupOptionBody}>
                        <span className={styles.pickupName}>{p.name}</span>
                        <span className={styles.pickupAddress}>
                          {p.address}
                        </span>
                        {p.hours && (
                          <span className={styles.pickupHours}>{p.hours}</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {/* В будущем — Яндекс.Карта с маршрутами до точек выдачи. */}
              <p className={styles.pickupMapNote}>
                Карта проезда (Яндекс.Карты) — появится здесь в следующем
                обновлении
              </p>
            </div>

            <div className={styles.cartSummaryItem}>
              <span className={styles.summaryLabel}>Ваш баланс</span>
              <span
                className={styles.summaryValue}
                style={{
                  color:
                    userPoints >= totalPointsCost
                      ? "var(--color-success)"
                      : "var(--color-danger)",
                  fontWeight: "var(--font-weight-semibold)",
                }}
              >
                {userPoints} баллов
              </span>
            </div>

            {!canAfford && (
              <div className={`${styles.cartSummaryItem} ${styles.error}`}>
                <span className={styles.summaryLabel}>
                  {!isAuthenticated
                    ? "Требуется авторизация"
                    : staleCount > 0 || unavailableCount > 0
                      ? "Есть недоступные товары"
                      : overStockRow
                        ? "Превышен остаток"
                        : pickupPointId == null
                          ? "Выберите точку выдачи"
                          : "Недостаточно баллов"}
                </span>
                <span className={styles.summaryValue}>
                  {isAuthenticated &&
                  staleCount === 0 &&
                  unavailableCount === 0 &&
                  !overStockRow &&
                  pickupPointId != null
                    ? `Не хватает: ${totalPointsCost - userPoints}`
                    : "—"}
                </span>
              </div>
            )}

            {canAfford && (
              <div className={styles.cartSummaryItem}>
                <span className={styles.summaryLabel}>
                  Останется после оплаты
                </span>
                <span
                  className={styles.summaryValue}
                  style={{
                    color: "var(--color-success)",
                    fontWeight: "var(--font-weight-semibold)",
                  }}
                >
                  {userPoints - totalPointsCost}{" "}
                  {pluralizePoints(userPoints - totalPointsCost)}
                </span>
              </div>
            )}

            <div className={styles.cartSummaryItem}>
              <span className={`${styles.summaryLabel} ${styles.summaryTotal}`}>
                К оплате
              </span>
              <span className={`${styles.summaryValue} ${styles.summaryTotal}`}>
                {totalPointsCost} баллов
              </span>
            </div>

            <button
              className={`${styles.checkoutBtn} ${!canAfford || checkoutLoading ? styles.disabled : ""}`}
              onClick={handleCheckout}
              disabled={!canAfford || checkoutLoading}
            >
              {checkoutLoading
                ? "Оформление..."
                : canAfford
                  ? `Оплатить ${totalPointsCost} баллов`
                  : "Недостаточно баллов"}
            </button>

            <div className={styles.pointsNote}>
              <p>
                Все товары приобретаются за баллы. Баллы можно заработать,
                участвуя в мероприятиях спортклуба.
              </p>
            </div>

            <div className={styles.cartActions}>
              <Link to="/shop" className={styles.continueShopping}>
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
        message={`Оплатить заказ на сумму ${checkoutDialog.totalPointsCost} баллов?\nТочка выдачи: ${checkoutDialog.pickupName}\nПосле оплаты у вас останется: ${checkoutDialog.remainingPoints} баллов`}
        onConfirm={confirmCheckout}
        onCancel={cancelCheckout}
        confirmText="Оплатить"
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
