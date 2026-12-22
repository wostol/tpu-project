import React from "react";
import { formatPoints } from "../../lib/plural";
import styles from "./BalancePlate.module.css";

/**
 * BalancePlate — «баланс» как ОБЪЕКТ УРОВНЯ СТРАНИЦЫ (общий концепт
 * PageHead): живёт в aside-слоте заголовка страницы, на одном уровне
 * с H1 («Магазин», «Корзина»).
 *
 * Рецепт — пилюля баллов §2.6 DESIGN v4: заливка --success-tint,
 * текст --success-ink (6.00 light / 9.87 dark), число tabular-nums.
 * Зелёный — маркер «живой валюты» пользователя; зелёный НЕ как цена
 * и НЕ как CTA (§1.2). Три состояния: гость / загрузка / баланс.
 */
const BalancePlate = ({ points, loading = false, isAuthenticated = true }) => {
  if (!isAuthenticated) {
    return (
      <section className={styles.plate} aria-label="Баланс баллов">
        <p className={styles.kicker}>Ваш баланс</p>
        <p className={styles.guest}>
          Войдите, чтобы видеть, сколько баллов доступно для заказов
        </p>
      </section>
    );
  }

  const safePoints = Number(points) || 0;

  return (
    <section className={styles.plate} aria-label="Баланс баллов">
      <p className={styles.kicker}>Ваш баланс</p>
      {loading ? (
        <p className={styles.checking}>
          <span className={styles.skeleton} aria-hidden="true" />
          Проверяем…
        </p>
      ) : (
        <p className={styles.value}>
          {formatPoints(safePoints)}
        </p>
      )}
    </section>
  );
};

export default BalancePlate;
