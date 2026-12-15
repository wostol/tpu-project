import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ShopPage.module.css";
import { ShopSkeleton } from "../components/ui/Skeleton";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "./ProductGlyph";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import useAuth from "../auth/useAuth";
import { useProfile } from "../Profile/useProfile";
import lionLogo from "../image/lionsib.svg";
// F-023: общий toast-компонент вместо локальной копии Notification.
import {
  ToastContainer,
  useNotifications,
} from "../components/ui/Notification";
import { error as logError } from "../lib/logger";
import { formatPoints, pluralizePoints } from "../lib/plural";
import { useCartStore, migrateLegacyCart } from "./cartStore";
import ProductModal from "./ProductModal";
import SizeTableModal from "./SizeTableModal";

/* ─── Подписи категорий (код БД → подпись на фронте) ─────────────────── */
const CATEGORY_LABELS = {
  merch: "Мерч",
  // P2 (аудит): «Услуги» → «Услуги ФОЦ» — точность против скидочного
  // правила платины: −10 % действует только на услуги физкультурно-
  // оздоровительного центра, а не на любые «услуги».
  foc_services: "Услуги ФОЦ",
  accessories: "Аксессуары",
};
const CATEGORY_ORDER = ["merch", "foc_services", "accessories"];

/* ─── Помощники варианта/цвета (Р1: SKU = размер × цвет) ──────────────── */

/** Уникальные цвета товара (порядок — как приходит из API, по sortOrder). */
const productColors = (product) => [
  ...new Map(
    (product.variants ?? [])
      .filter((v) => v.colorId)
      .map((v) => [
        v.colorId,
        {
          colorId: v.colorId,
          colorName: v.colorName,
          colorHex: v.colorHex,
        },
      ]),
  ).values(),
];

/** Остаток цвета = сумма остатков вариантов этого цвета (D16). */
const colorStock = (product, colorId) =>
  (product.variants ?? [])
    .filter((v) => (colorId != null ? v.colorId === colorId : true))
    .reduce((sum, v) => sum + (v.stock ?? 0), 0);

/** Первый доступный вариант цвета (min sortOrder) — уходит в корзину. */
const firstVariantOfColor = (product, colorId) =>
  (product.variants ?? [])
    .filter((v) => (colorId != null ? v.colorId === colorId : true))
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .find((v) => (v.stock ?? 0) > 0) ?? null;

/* ─── Карточка товара (аудит §4: единая анатомия + swatches-SKU) ──────── */

const ProductCard = ({
  product,
  isAuthenticated,
  userPoints,
  onOpen,
  onQuickAdd,
  onOpenSizeTable,
}) => {
  const colors = productColors(product);
  const hasSizes = (product.variants ?? []).some((v) => v.sizeCode !== "none");

  // A2 (аудит): swatches — реальный переключатель SKU, а не декор.
  // Выбранный цвет меняет титул, остаток, бейдж и то, что уйдёт в корзину.
  const [selectedColorId, setSelectedColorId] = useState(() => {
    const firstInStock = colors.find((c) => colorStock(product, c.colorId) > 0);
    return firstInStock?.colorId ?? colors[0]?.colorId ?? null;
  });

  const selectedColor =
    colors.find((c) => c.colorId === selectedColorId) ?? null;

  const stock = colorStock(product, selectedColorId);
  const notEnough =
    isAuthenticated && userPoints != null ? product.points - userPoints : null;
  const cantAfford = notEnough != null && notEnough > 0;
  const outOfStock = stock === 0;

  const displayName =
    colors.length > 1 && selectedColor
      ? `${product.name} · ${selectedColor.colorName}`
      : product.name;

  // Meta-чип (аудит): «размер — в корзине» для одежды ИЛИ фактура услуги
  // («10 посещений»), взятая из названия — данных больше в БД нет.
  const serviceMatch = product.name.match(/\(([^)]+)\)/);
  const metaText = hasSizes
    ? "размер — в корзине"
    : serviceMatch
      ? /^(месяц|неделя|год|полгода|день)$/i.test(serviceMatch[1].trim())
        ? `на ${serviceMatch[1].trim()}`
        : serviceMatch[1].trim()
      : "";

  const handleAdd = (e) => {
    e.stopPropagation();
    const variant = firstVariantOfColor(product, selectedColorId);
    if (!variant) {
      onQuickAdd(product, null);
      return;
    }
    onQuickAdd(product, variant);
  };

  const buttonLabel = outOfStock
    ? "Нет в наличии"
    : cantAfford
      ? `Не хватает ${notEnough}`
      : "В корзину";

  return (
    <article className={styles.productCard} onClick={() => onOpen(product)}>
      {/* MEDIA 4:3 — светлый фон #F4F7FB: чёрный и белый товар читаются
          одинаково; синий остаётся цветом кнопок и шапки. Буквы-фолбэк
          заменены глифом класса (ProductGlyph). */}
      <div className={styles.productImage}>
        <div className={styles.imagePlaceholder}>
          <SafeImage
            src={imageUrl(product.image)}
            alt={product.name}
            fallback={
              <ProductGlyph
                name={product.name}
                colorHex={selectedColor?.colorHex ?? null}
                className={styles.productGlyph}
              />
            }
          />
        </div>
        {/* Бейдж остатка (вернут из макета 2): три состояния. */}
        {stock > 5 && <span className={styles.stockBadgeIn}>В наличии</span>}
        {stock > 0 && stock <= 5 && (
          <span className={styles.stockBadgeLow}>Осталось {stock}</span>
        )}
        {stock === 0 && (
          <span className={styles.stockBadgeOut}>Нет в наличии</span>
        )}
        {/* Скидка платинового уровня — только услуги ФОЦ (B-021).
            Левый верхний угол: правый занят бейджем остатка. */}
        {product.categoryName === "foc_services" && (
          <span className={styles.platinumBadge}>−10 % · Платиновый лев</span>
        )}
      </div>

      <div className={styles.productInfo}>
        {/* Категория: точка + имя, капс 10px. */}
        <p className={styles.productCategory}>
          <span
            className={styles.categoryDot}
            data-category={product.categoryName ?? "other"}
            aria-hidden="true"
          />
          {CATEGORY_LABELS[product.categoryName] ?? "Каталог"}
        </p>

        <h3 className={styles.productName}>{displayName}</h3>
        <p className={styles.productDescription}>{product.description}</p>

        {/* Строка опций: swatches-SKU для товаров с выбором цвета;
            слот постоянной высоты — карточки не разъезжаются. */}
        <div className={styles.cardOptionsRow}>
          {colors.length > 1 && (
            <div
              className={styles.cardColors}
              role="radiogroup"
              aria-label="Цвет"
            >
              {colors.map((c) => (
                <button
                  key={c.colorId}
                  type="button"
                  role="radio"
                  aria-checked={selectedColorId === c.colorId}
                  className={`${styles.colorDot} ${
                    selectedColorId === c.colorId ? styles.colorDotActive : ""
                  }`}
                  style={{ background: c.colorHex ?? "#ccc" }}
                  title={c.colorName}
                  aria-label={c.colorName}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedColorId(c.colorId);
                  }}
                />
              ))}
              <span className={styles.cardColorsLabel}>
                {selectedColor?.colorName}
              </span>
            </div>
          )}
          {metaText && <span className={styles.metaChip}>{metaText}</span>}
        </div>

        <div className={styles.productFooter}>
          <div className={styles.productPriceWrapper}>
            <div className={styles.productPoints}>
              {formatPoints(product.points)}
            </div>
            {product.price ? (
              <div className={styles.productRubles}>
                розница ≈ {product.price.toLocaleString("ru-RU")} ₽
              </div>
            ) : null}
          </div>
          {/* Одна главная кнопка на всех карточках (аудит): «Выбрать
              размер» обещал несуществующий шаг — размер выбирается в
              строке корзины (чипы S–XXL уже там). */}
          <button
            className={styles.addToCartBtn}
            onClick={handleAdd}
            disabled={outOfStock || cantAfford}
          >
            <span aria-hidden="true">+</span> {buttonLabel}
          </button>
        </div>

        {/* «Не хватает N» — цифра живёт на disabled-кнопке (параллельно
            «Нет в наличии»); здесь — только путь к решению (аудит). */}
        {cantAfford && !outOfStock && (
          <div className={styles.notEnough}>
            <Link
              to="/events"
              className={styles.notEnoughLink}
              onClick={(e) => e.stopPropagation()}
            >
              К афише мероприятий →
            </Link>
          </div>
        )}

        {/* Строка «Таблица размеров» — постоянной высоты (аудит):
            карточки с размером и без не разъезжаются. */}
        <div className={styles.sizeTableRow}>
          {hasSizes ? (
            <button
              className={styles.sizeTableLink}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSizeTable();
              }}
            >
              Таблица размеров
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
};

/* ─── Страница магазина (аудит: slim head + витрина) ──────────────────── */

const ShopPage = () => {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading");
  const [activeCategory, setActiveCategory] = useState("all");
  const [modalProduct, setModalProduct] = useState(null);
  const [sizeTableOpen, setSizeTableOpen] = useState(false);
  // F-023: toast из общего хука.
  const { notifications, addNotification, removeNotification } =
    useNotifications();

  // Корзина — единый zustand-стор (localStorage: "sportclub-cart").
  const addToCart = useCartStore((s) => s.add);
  const syncWithCatalog = useCartStore((s) => s.syncWithCatalog);

  // Баланс пользователя — для состояния «не хватает баллов» на карточках.
  const { isAuthenticated } = useAuth();
  const { profile } = useProfile();
  const userPoints = isAuthenticated ? (profile?.totalPoints ?? 0) : null;

  const loadProducts = useCallback(async () => {
    setStatus("loading");
    try {
      const data = await apiRequest("/shop");
      const list = Array.isArray(data) ? data : [];
      setProducts(list);
      setStatus("ready");
      // Корзину сверяем с каталогом ПОСЛЕ загрузки (легаси-строки без
      // variantId мапятся на варианты, пропавшие варианты удаляются).
      const changed = syncWithCatalog(list);
      if (changed > 0) {
        addNotification(
          "Корзина обновлена",
          "Часть товаров изменилась — состав корзины актуализирован",
        );
      }
    } catch (error) {
      logError("Ошибка загрузки товаров:", error);
      setStatus("error");
    }
  }, [syncWithCatalog, addNotification]);

  useEffect(() => {
    migrateLegacyCart();
    loadProducts();
  }, [loadProducts]);

  /* Категории с количеством — как в дизайне: Все (8) · Мерч (2) · … */
  const categories = useMemo(() => {
    const counts = new Map();
    for (const p of products) {
      const key = p.categoryName ?? "other";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const tabs = [{ key: "all", label: "Все", count: products.length }];
    const keys = [...counts.keys()].sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a);
      const ib = CATEGORY_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    for (const key of keys) {
      tabs.push({
        key,
        label: CATEGORY_LABELS[key] ?? key,
        count: counts.get(key),
      });
    }
    return tabs;
  }, [products]);

  const visibleProducts = useMemo(
    () =>
      activeCategory === "all"
        ? products
        : products.filter(
            (p) => (p.categoryName ?? "other") === activeCategory,
          ),
    [products, activeCategory],
  );

  /* Янтарный баннер (макет 2, оставлен условным): баланс не покрывает
     даже самый доступный доступный товар. */
  const cheapestAvailable = useMemo(() => {
    const available = products.filter((p) => (p.stock ?? 0) > 0);
    return available.length
      ? Math.min(...available.map((p) => p.points))
      : null;
  }, [products]);
  const lowBalance =
    isAuthenticated &&
    userPoints != null &&
    cheapestAvailable != null &&
    cheapestAvailable > userPoints;

  const handleOpenProduct = (product) => {
    setModalProduct(product);
  };

  const handleCloseModal = () => setModalProduct(null);

  /** Быстрая покупка с карточки — конкретный SKU (цвет выбран swatch'ем,
      размер — первый доступный, меняется чипами в строке корзины). */
  const handleQuickAdd = (product, variant) => {
    if (!variant) {
      addNotification("Нет в наличии", product.name, { variant: "error" });
      return;
    }
    addToCart(product.id, variant.id, 1);
    const details = [
      variant.colorName,
      variant.sizeCode !== "none" ? `размер ${variant.sizeName}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    // Аудит: подтверждение — toast «перейти в корзину», а не плашка
    // под сеткой (вне поля зрения после добавления).
    addNotification("Добавлено", details, {
      link: { to: "/cart", label: "перейти в корзину" },
    });
  };

  const handleAddFromModal = (product, variant, quantity) => {
    addToCart(product.id, variant.id, quantity);
    const details = [
      variant.colorName,
      variant.sizeCode !== "none" ? `размер ${variant.sizeName}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    addNotification("Добавлено", details, {
      link: { to: "/cart", label: "перейти в корзину" },
    });
  };

  if (status === "loading") {
    return <ShopSkeleton count={3} />;
  }

  return (
    <div className={styles.shopPage}>
      <ToastContainer
        notifications={notifications}
        onClose={removeNotification}
      />

      {/* Slim head (аудит §1): магазин — целевая страница, полноценный
          hero не нужен. Одна строка: слева H1 + ценность, справа чип
          баланса и «Как копятся баллы». Баланс живёт на СТРАНИЦЕ, а не
          в шапке сайта (решение владельца). Высота ~90–110 px. */}
      <div className={styles.shopHead}>
        <img
          src={lionLogo}
          alt=""
          aria-hidden="true"
          className={styles.shopHeadLion}
        />
        <div className={styles.shopHeadMain}>
          <h1 className={styles.shopTitle}>Магазин</h1>
          <p className={styles.shopTagline}>Оплата — только баллами клуба</p>
        </div>
        <div className={styles.shopHeadSide}>
          {isAuthenticated && (
            <span className={styles.balanceChip} title="Ваш баланс">
              <svg
                className={styles.balanceCoin}
                viewBox="0 0 24 24"
                width="16"
                height="16"
                aria-hidden="true"
                focusable="false"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="currentColor"
                  opacity="0.25"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <path
                  d="M12 7.5v9M9.4 9.6c0-1.2 1.1-1.8 2.6-1.8s2.6.6 2.6 1.7c0 2.4-5.2 1.3-5.2 3.7 0 1.1 1.1 1.7 2.6 1.7s2.6-.6 2.6-1.8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              <span className={styles.balanceValue}>
                {profile?.totalPoints ?? 0}{" "}
                {pluralizePoints(profile?.totalPoints ?? 0)}
              </span>
            </span>
          )}
          <Link to="/levels#how-to" className={styles.howToLink}>
            Как копятся баллы →
          </Link>
        </div>
      </div>

      {/* Условный янтарный баннер из макета 2 (аудит §2). */}
      {lowBalance && (
        <div className={styles.lowBalanceBanner} role="status">
          <span className={styles.lowBalanceText}>
            Баллов не хватает даже на самый доступный товар — от{" "}
            {formatPoints(cheapestAvailable)}
          </span>
          <Link to="/events" className={styles.lowBalanceCta}>
            К афише мероприятий →
          </Link>
        </div>
      )}

      <div className={styles.shopContainer}>
        {status === "error" ? (
          <div className={styles.shopError}>
            <p>Не удалось загрузить товары</p>
            <button onClick={loadProducts}>Повторить</button>
          </div>
        ) : products.length === 0 ? (
          <div className={styles.shopEmpty}>Товары скоро появятся</div>
        ) : (
          <>
            <div className={styles.filterBar} role="tablist">
              {categories.map((c) => (
                <button
                  key={c.key}
                  role="tab"
                  aria-selected={activeCategory === c.key}
                  className={`${styles.filterTab} ${
                    activeCategory === c.key ? styles.filterTabActive : ""
                  }`}
                  onClick={() => setActiveCategory(c.key)}
                >
                  {c.label}
                  <span className={styles.filterCount}>{c.count}</span>
                </button>
              ))}
            </div>

            <div className={styles.productsGrid}>
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isAuthenticated={isAuthenticated}
                  userPoints={userPoints}
                  onOpen={handleOpenProduct}
                  onQuickAdd={handleQuickAdd}
                  onOpenSizeTable={() => setSizeTableOpen(true)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {modalProduct && (
        <ProductModal
          product={modalProduct}
          userPoints={userPoints}
          onClose={handleCloseModal}
          onAdd={handleAddFromModal}
          onOpenSizeTable={() => setSizeTableOpen(true)}
        />
      )}
      {sizeTableOpen && (
        <SizeTableModal onClose={() => setSizeTableOpen(false)} />
      )}
    </div>
  );
};

export default ShopPage;
