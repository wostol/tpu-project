import { useState, useEffect, useCallback } from "react";
import styles from "./ShopPage.module.css";
import { ShopSkeleton } from "../components/ui/Skeleton";
import SafeImage from "../components/ui/SafeImage";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
// F-023: общий toast-компонент вместо локальной копии Notification.
import {
  ToastContainer,
  useNotifications,
} from "../components/ui/Notification";
import { error as logError } from "../lib/logger";
import { useCartStore, migrateLegacyCart, cartTotalCount } from "./cartStore";

// ─── Страница магазина ───
// F-023: локальная копия <Notification/> удалена — используется общий
// компонент src/components/ui/Notification.jsx (было 2 дубликата кода+CSS).
const ShopPage = () => {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading");
  // F-023: toast из общего хука.
  const { notifications, addNotification, removeNotification } =
    useNotifications();

  // Корзина — единый zustand-стор (localStorage: "sportclub-cart")
  const cartItems = useCartStore((s) => s.items);
  const addToCart = useCartStore((s) => s.add);
  // Багфикс #3: убрана прямая DOM-манипуляция бейджем корзины — Header
  // уже реактивно читает useCartStore, ручное обновление .cart-badge
  // дублировало логику и могло рассинхрониться.

  const loadProducts = useCallback(async () => {
    setStatus("loading");
    try {
      const data = await apiRequest("/shop");
      setProducts(Array.isArray(data) ? data : []);
      setStatus("ready");
    } catch (error) {
      logError("Ошибка загрузки товаров:", error);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    migrateLegacyCart();
    loadProducts();
  }, [loadProducts]);

  const handleAddToCart = (product) => {
    addToCart(product.id);
    addNotification("Товар добавлен!", `${product.name} добавлен в корзину`);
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

      <div className={styles.shopHeader}>
        <h1 className={styles.shopTitle}>Магазин</h1>
        <p className={styles.shopSubtitle}>
          Официальная мерчендайзинг продукция
        </p>
      </div>

      <div className={styles.shopContainer}>
        {status === "error" ? (
          <div className={styles.shopError}>
            <p>Не удалось загрузить товары</p>
            <button onClick={loadProducts}>Повторить</button>
          </div>
        ) : products.length === 0 ? (
          <div className={styles.shopEmpty}>Товары скоро появятся</div>
        ) : (
          <div className={styles.productsGrid}>
            {products.map((product) => (
              <div key={product.id} className={styles.productCard}>
                <div className={styles.productImage}>
                  <div className={styles.imagePlaceholder}>
                    <SafeImage
                      src={imageUrl(product.image)}
                      alt={product.name}
                    />
                  </div>
                </div>
                <div className={styles.productInfo}>
                  <h3 className={styles.productName}>{product.name}</h3>
                  <p className={styles.productDescription}>
                    {product.description}
                  </p>
                  <div className={styles.productFooter}>
                    <div className={styles.productPriceWrapper}>
                      <div className={styles.productPoints}>
                        {product.points || 0} баллов
                      </div>
                      {product.price && (
                        <div className={styles.productRubles}>
                          {product.price} ₽
                        </div>
                      )}
                    </div>
                    <button
                      className={styles.addToCartBtn}
                      onClick={() => handleAddToCart(product)}
                    >
                      <span>+</span> В корзину
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ShopPage;
