import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { OrderDetailSkeleton } from "../components/ui/Skeleton"; // задача 4: matching-скелетон
import cap from "../image/cap.png";
import styles from "./OrderDetailPage.module.css";

const statusLabels = {
  completed: "Завершён",
  // К4 (решение принято): pending = «оплачен баллами, ждёт подтверждения».
  pending: "Ожидает подтверждения",
  processing: "В обработке",
  preparing: "Готовится",
  ready: "Готов к выдаче",
  picked_up: "Выдан",
  cancelled: "Отменён",
  refunded: "Возврат оформлен",
};

const pluralizePoints = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "баллов";
  if (m10 === 1) return "балл";
  if (m10 >= 2 && m10 <= 4) return "балла";
  return "баллов";
};

const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiRequest(`/profile/orders/${id}`)
      .then((data) => !cancelled && setOrder(data))
      .catch(
        (e) =>
          !cancelled && setError(e.message || "Не удалось загрузить заказ"),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Задача 4: matching-скелетон деталей заказа (был ShopSkeleton).
  if (loading) return <OrderDetailSkeleton />;
  if (error) return <div className={styles.error}>{error}</div>;
  if (!order) return null;

  return (
    <div className={styles.detail}>
      <button
        type="button"
        onClick={() => navigate("/profile?tab=orders")}
        className={styles.back}
      >
        ← К списку заказов
      </button>

      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>
            Заказ {order.number ? `№ ${order.number}` : `№${order.id}`}
          </h1>
          <p className={styles.meta}>
            {order.date} {order.time ? `• ${order.time}` : ""}
          </p>
        </div>
        <span className={styles.status}>
          {statusLabels[order.status] || order.status}
        </span>
      </header>

      {order.pickupAddress && (
        <section className={styles.pickupBlock}>
          <span className={styles.pickupTitle}>Точка выдачи</span>
          <p className={styles.pickupAddress}>{order.pickupAddress}</p>
          <p className={styles.pickupHint}>
            Возьмите с собой студенческий билет — заказ выдаётся лично.
          </p>
        </section>
      )}

      <section className={styles.items}>
        {order.items.map((it) => (
          <article key={it.id} className={styles.item}>
            <div className={styles.itemImage}>
              <img src={imageUrl(it.image) || cap} alt={it.name} />
            </div>
            <div className={styles.itemInfo}>
              <h3 className={styles.itemName}>{it.name}</h3>
              {it.sizeLabel && it.sizeLabel !== "Без размера" && (
                <p className={styles.itemSize}>Размер: {it.sizeLabel}</p>
              )}
              <p className={styles.itemLine}>
                {it.points} {pluralizePoints(it.points)} × {it.quantity} шт.
              </p>
            </div>
            <div className={styles.itemTotal}>
              {it.linePoints} {pluralizePoints(it.linePoints)}
            </div>
          </article>
        ))}
      </section>

      <footer className={styles.total}>
        <span>Итого списано</span>
        <span className={styles.totalValue}>
          −{order.totalPoints} {pluralizePoints(order.totalPoints)}
        </span>
      </footer>
    </div>
  );
};

export default OrderDetailPage;
