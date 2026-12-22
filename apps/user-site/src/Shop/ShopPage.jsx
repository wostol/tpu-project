import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ShopPage.module.css";
import { ShopSkeleton } from "../components/ui/Skeleton";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "./ProductGlyph";
import { apiRequest } from "../auth/apiClient";
import useAuth from "../auth/useAuth";
import { useProfile } from "../Profile/useProfile";
// Глобальные тосты (DESIGN.md §6): один провайдер, намерения product/event.
import { useToast } from "../components/ui/Toast";
import { error as logError } from "../lib/logger";
import { formatPoints } from "../lib/plural";
import { useCartStore, migrateLegacyCart } from "./cartStore";
import { mediaForColor } from "./productMedia";
import ProductModal from "./ProductModal";
import ShopBalance from "./ShopBalance";
import SizeTableModal from "./SizeTableModal";
// Единое правило скидки «Платинового льва» (шаг 1): один источник для
// карточки, модалки и корзины вместо трёх дублирующихся констант.
import {
  isFocService,
  isPlatinumLevel,
  platinumUnit,
  discountPercentLabel,
} from "./discount";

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

/** Размеры товара, доступные к покупке (по всем цветам): строка для
 *  meta-чипа карточки. Единая модель размеров: склад живёт на варианте
 *  (размер × цвет, D16), карточка честно показывает «Размеры: S–XL». */
const sizesInStockLabel = (product) => {
  const names = [
    ...new Map(
      (product.variants ?? [])
        .filter((v) => v.sizeCode !== "none" && (v.stock ?? 0) > 0)
        .map((v) => [v.sizeId, v.sizeName]),
    ).values(),
  ];
  if (names.length === 0) return null;
  if (names.length >= 3)
    return `Размеры: ${names[0]}–${names[names.length - 1]}`;
  return `Размеры: ${names.join(" · ")}`;
};

/* ─── Карточка товара (аудит §4: единая анатомия + swatches-SKU) ──────── */

const ProductCard = ({
  product,
  isAuthenticated,
  userPoints,
  isPlatinum,
  onOpen,
  onQuickAdd,
  onOpenSizeTable,
}) => {
  const colors = productColors(product);
  const hasSizes = (product.variants ?? []).some((v) => v.sizeCode !== "none");
  const isFoc = isFocService(product);

  // A2 (аудит): swatches — реальный переключатель SKU, а не декор.
  // Выбранный цвет меняет титул, остаток, бейдж и то, что уйдёт в корзину.
  const [selectedColorId, setSelectedColorId] = useState(() => {
    const firstInStock = colors.find((c) => colorStock(product, c.colorId) > 0);
    return firstInStock?.colorId ?? colors[0]?.colorId ?? null;
  });

  const selectedColor =
    colors.find((c) => c.colorId === selectedColorId) ?? null;

  const stock = colorStock(product, selectedColorId);
  const outOfStock = stock === 0;
  // Шаг 2 (аудит §2): янтарный бейдж — только новость (≤ 3), не шум.
  const lowStock = !outOfStock && stock <= 3;

  // Шаг 1 (аудит §0): скидка — только на строке цены ФОЦ. Неплатина
  // видит базу + чип-обещание; платина — зачёркнутую базу, итог и чип
  // «применён». Нехватка считается от честной (итоговой) цены.
  const focFinal = isFoc && isPlatinum ? platinumUnit(product.points) : null;
  const unitPrice = focFinal ?? product.points;
  const notEnough =
    isAuthenticated && userPoints != null ? unitPrice - userPoints : null;
  const cantAfford = notEnough != null && notEnough > 0;

  // Аудит (P2): точка-разделитель не склеивает SKU-атрибут в заголовок —
  // цвет живёт в подписи swatch-группы (cardColorsLabel), H3 — только товар.
  const displayName = product.name;

  // Шаг 4 (аудит §4): одна мета-строка на КАЖДОЙ карточке —
  // размеры / фактура услуги / количество цветов (мультицвет без сетки).
  const serviceMatch = product.name.match(/\(([^)]+)\)/);
  const sizesLabel = hasSizes ? sizesInStockLabel(product) : null;
  const colorCountLabel =
    colors.length > 1
      ? `${colors.length} ${colors.length >= 5 ? "цветов" : "цвета"}`
      : null;
  const metaText =
    sizesLabel ??
    (serviceMatch
      ? /^(месяц|неделя|год|полгода|день)$/i.test(serviceMatch[1].trim())
        ? `на ${serviceMatch[1].trim()}`
        : serviceMatch[1].trim()
      : null) ??
    colorCountLabel;

  const handleAdd = (e) => {
    e.stopPropagation();
    const variant = firstVariantOfColor(product, selectedColorId);
    if (!variant) {
      onQuickAdd(product, null);
      return;
    }
    onQuickAdd(product, variant);
  };

  // Аудит: нехватка баллов НЕ блокирует добавление — предмет кладётся в
  // корзину, проверка проходит при оформлении (когда баллы появятся).
  // Кнопка дизейблится только при отсутствии варианта.
  const buttonLabel = outOfStock ? "Нет в наличии" : "В корзину";
  const mediaLabel = `Открыть: ${product.name}${
    selectedColor ? ` · ${selectedColor.colorName}` : ""
  }`;

  return (
    <article
      className={styles.productCard}
      data-category={product.categoryName ?? "other"}
      onClick={() => onOpen(product, selectedColorId)}
    >
      {/* MEDIA 4:3 — tint-фон категории (шаг 5): чёрный и белый товар
          читаются одинаково; синий остаётся цветом кнопок и шапки.
          Изображение следует за выбранным цветом (mediaForColor): у
          мультицветных товаров — нейтральный силуэт + подпись цвета.
          Вся карточка кликабельна мышью; фокус-стоп для клавиатуры —
          кнопка медиа-зоны (шаг 4: hover не единственный носитель). */}
      <div
        className={styles.productImage}
        data-category={product.categoryName ?? "other"}
      >
        <button
          type="button"
          className={styles.cardMediaBtn}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(product, selectedColorId);
          }}
          aria-label={mediaLabel}
        >
          <span className={styles.imagePlaceholder}>
            <SafeImage
              src={mediaForColor(product, selectedColorId)}
              alt={product.name}
              fallback={
                <ProductGlyph
                  name={product.name}
                  colorHex={selectedColor?.colorHex ?? null}
                  className={styles.productGlyph}
                />
              }
            />
          </span>
          {/* Шеврон «открыть» — проявляется на hover/focus (шаг 4);
              в покое и на тач ничего не значит, поэтому aria-hidden. */}
          <span className={styles.cardChevron} aria-hidden="true">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </span>
        </button>
        {/* Бейджи остатка (шаг 2): только новости — янтарное «Осталось N»
            при ≤ 3 и красное «Нет». Константного «В наличии» нет. */}
        {lowStock && (
          <span className={styles.stockBadgeLow}>Осталось {stock}</span>
        )}
        {outOfStock && (
          <span className={styles.stockBadgeOut}>Нет в наличии</span>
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

        {/* Мета-строка (шаг 4): зарезервирована на каждой карточке,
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

        {/* Слот «Таблица размеров» (шаг 4): постоянной высоты, НАД футером
            — цена прижата к низу карточки одинаково везде. */}
        <div className={styles.cardLinkRow}>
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

        {/* «Не хватает N» — информационная строка, а не блокировка:
            предмет всё равно можно положить в корзину и оформить позже,
            когда баллы появятся. */}
        {cantAfford && !outOfStock && (
          <div className={styles.notEnough}>
            <span className={styles.notEnoughText}>
              Не хватает {formatPoints(notEnough)}
            </span>
            <Link
              to="/events"
              className={styles.notEnoughLink}
              onClick={(e) => e.stopPropagation()}
            >
              К афише мероприятий
            </Link>
          </div>
        )}

        {/* Футер (шаг 4): margin-top:auto прижимает цену к низу карточки
            одинаково на всех карточках. Скидка — только на строке цены
            ФОЦ (шаг 1): платина — зачёркнутая база + итог + «применён». */}
        <div className={styles.productFooter}>
          <div className={styles.productPriceWrapper}>
            {focFinal != null ? (
              <>
                <div className={styles.productPointsStruck}>
                  {formatPoints(product.points)}
                </div>
                <div className={styles.productPoints}>
                  {formatPoints(focFinal)}
                </div>
                <span className={styles.discountChipApplied}>
                  {discountPercentLabel()} применён
                </span>
              </>
            ) : (
              <>
                <div className={styles.productPoints}>
                  {formatPoints(product.points)}
                </div>
                {isFoc && (
                  <span className={styles.discountChipPromise}>
                    {discountPercentLabel()} для Платинового льва
                  </span>
                )}
              </>
            )}
            {product.price ? (
              <div className={styles.productRubles}>
                розница ≈ {product.price.toLocaleString("ru-RU")} ₽
              </div>
            ) : null}
          </div>
          {/* Одна главная кнопка на всех карточках (аудит). Нехватка
              баллов не блокирует: добавить можно всегда, проверка — при
              оформлении заказа (см. CartPage). */}
          <button
            className={styles.addToCartBtn}
            onClick={handleAdd}
            disabled={outOfStock}
          >
            <span aria-hidden="true">+</span> {buttonLabel}
          </button>
        </div>
      </div>
    </article>
  );
};

/* ─── Страница магазина (аудит: slim head + витрина) ──────────────────── */

/* Сортировка появляется, когда каталог перерастает порог в 8 позиций
   (аудит P2: «слот под неё стоит зарезервировать на рост каталога»).
   Порог — константа: при текущем каталоге шума нет, слот готов. */
const SORT_THRESHOLD = 8;

const ShopPage = () => {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading");
  const [activeCategory, setActiveCategory] = useState("all");
  const [modalProduct, setModalProduct] = useState(null);
  const [modalColorId, setModalColorId] = useState(null);
  const [sizeTableOpen, setSizeTableOpen] = useState(false);
  const [sortMode, setSortMode] = useState("default");
  const toast = useToast();

  // Корзина — единый zustand-стор (localStorage: "sportclub-cart").
  const addToCart = useCartStore((s) => s.add);
  const syncWithCatalog = useCartStore((s) => s.syncWithCatalog);

  // Баланс пользователя — для состояния «не хватает баллов» на карточках
  // и для строки баланса над витриной. Платина — для превью скидки на
  // строках цены ФОЦ (шаг 1; сервер решает на checkout сам — B-021).
  const { isAuthenticated } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const userPoints = isAuthenticated ? (profile?.totalPoints ?? 0) : null;
  const isPlatinum = isPlatinumLevel(profile);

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
        toast.info("Корзина обновлена", {
          description:
            "Часть товаров изменилась — состав корзины актуализирован",
        });
      }
    } catch (error) {
      logError("Ошибка загрузки товаров:", error);
      setStatus("error");
    }
  }, [syncWithCatalog, toast]);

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

  const sortedProducts = useMemo(() => {
    if (sortMode === "default") return visibleProducts;
    const list = [...visibleProducts];
    if (sortMode === "cheap") list.sort((a, b) => a.points - b.points);
    if (sortMode === "expensive") list.sort((a, b) => b.points - a.points);
    return list;
  }, [visibleProducts, sortMode]);

  /* Янтарный баннер (макет 2, оставлен условным): баланс не покрывает
     даже самый доступный доступный товар. */
  const cheapestAvailable = useMemo(() => {
    // Багфикс: раньше фильтровали по p.stock — у ShopItem нет такого поля
    // (остатки живут на вариантах, D16), фильтр всегда был пуст и баннер
    // не показывался никогда. Наличие = любой вариант с остатком.
    const available = products.filter((p) =>
      (p.variants ?? []).some((v) => (v.stock ?? 0) > 0),
    );
    return available.length
      ? Math.min(...available.map((p) => p.points))
      : null;
  }, [products]);
  const lowBalance =
    isAuthenticated &&
    userPoints != null &&
    cheapestAvailable != null &&
    cheapestAvailable > userPoints;

  const handleOpenProduct = (product, colorId = null) => {
    setModalProduct(product);
    setModalColorId(colorId);
  };

  const handleCloseModal = () => setModalProduct(null);

  /** Быстрая покупка с карточки — конкретный SKU (цвет выбран swatch'ем,
      размер — первый доступный, меняется чипами в строке корзины).
      Остаток варианта передаётся в add() — накопить в корзине больше
      наличного (перекуп) невозможно; на пределе — тост-пояснение. */
  const handleQuickAdd = (product, variant) => {
    if (!variant) {
      toast.error("Нет в наличии", {
        description: `${product.name} — выбранный цвет закончился`,
      });
      return;
    }
    const res = addToCart(product.id, variant.id, 1, variant.stock);
    const details = [
      variant.colorName,
      variant.sizeCode !== "none" ? `размер ${variant.sizeName}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    if (res?.clamped) {
      toast.warning("В корзине уже максимум", {
        description: `${product.name} — в наличии только ${variant.stock} шт.`,
      });
      return;
    }
    toast.product("Добавлено в корзину", {
      description: [product.name, details].filter(Boolean).join(" · "),
      link: { to: "/cart", label: "перейти в корзину" },
    });
  };

  const handleAddFromModal = (product, variant, quantity) => {
    const res = addToCart(product.id, variant.id, quantity, variant.stock);
    if (res?.clamped) {
      // Модалка уже закрылась (onClose в ProductModal) — тост честно
      // объясняет, почему в корзине меньше, чем просили.
      toast.warning("Добавили меньше — нет столько в наличии", {
        description: `${product.name} — в корзине ${res.quantity} из ${variant.stock} доступных шт.`,
      });
      return;
    }
    const details = [
      variant.colorName,
      variant.sizeCode !== "none" ? `размер ${variant.sizeName}` : null,
      quantity > 1 ? `${quantity} шт.` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    toast.product("Добавлено в корзину", {
      description: [product.name, details].filter(Boolean).join(" · "),
      link: { to: "/cart", label: "перейти в корзину" },
    });
  };

  if (status === "loading") {
    return <ShopSkeleton count={3} />;
  }

  return (
    <div className={styles.shopPage}>
      {/* Slim head (аудит §1 + шаг 1): магазин — целевая страница, полный
          hero не нужен. Одна строка: H1 + состав витрины. Баланс вынесен
          отдельным элементом над витриной (ShopBalance): пользователь
          видит свою «валюту» до выбора товара. */}
      <div className={styles.shopHead}>
        <div className={styles.shopHeadMain}>
          <h1 className={styles.shopTitle}>Магазин</h1>
          <p className={styles.shopTagline}>
            Мерч клуба и услуги ФОЦ за заработанные баллы
          </p>
        </div>
      </div>

      {/* Баланс — отдельный элемент сверху страницы (ревью магазина). */}
      <ShopBalance
        points={userPoints}
        loading={profileLoading}
        isAuthenticated={isAuthenticated}
      />

      {/* Условный янтарный баннер из макета 2 (аудит §2). */}
      {lowBalance && (
        <div className={styles.lowBalanceBanner} role="status">
          <span className={styles.lowBalanceText}>
            Баллов не хватает даже на самый доступный товар — от{" "}
            {formatPoints(cheapestAvailable)}
          </span>
          <Link to="/events" className={styles.lowBalanceCta}>
            К афише мероприятий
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
                  {/* Шаг 5: чипы фильтра несут те же цветовые точки, что и
                      карточки, — фильтр и витрина читаются одной системой. */}
                  {c.key !== "all" && (
                    <span
                      className={styles.filterDot}
                      data-category={c.key}
                      aria-hidden="true"
                    />
                  )}
                  {c.label}
                  <span className={styles.filterCount}>{c.count}</span>
                </button>
              ))}
              {/* Слот сортировки (аудит P2): появляется при каталоге > 8
                  позиций — сейчас порог не достигнут, растёт вместе с
                  каталогом автоматически. */}
              {visibleProducts.length > SORT_THRESHOLD && (
                <label className={styles.sortSlot}>
                  <span className={styles.sortLabel}>Сортировка</span>
                  <select
                    className={styles.sortSelect}
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value)}
                  >
                    <option value="default">По умолчанию</option>
                    <option value="cheap">Дешевле</option>
                    <option value="expensive">Дороже</option>
                  </select>
                </label>
              )}
            </div>

            <div className={styles.productsGrid}>
              {sortedProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isAuthenticated={isAuthenticated}
                  userPoints={userPoints}
                  isPlatinum={isPlatinum}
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
          initialColorId={modalColorId}
          userPoints={userPoints}
          isPlatinum={isPlatinum}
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
