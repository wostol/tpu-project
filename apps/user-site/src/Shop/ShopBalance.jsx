import { Link } from "react-router-dom";
import styles from "./ShopBalance.module.css";
import { formatPoints, pluralizePoints } from "../lib/plural";

/**
 * ShopBalance — баланс баллов пользователя сверху страницы магазина.
 *
 * Задача (ревью магазина): баланс нигде не показывался, хотя все цены
 * витрины — в баллах. Это отдельный элемент над витриной, а не чип в
 * шапке: пользователь видит свою «валюту» до того, как начал выбирать.
 *
 * Три состояния: гость, загрузка профиля, баланс. Числа — tabular-nums
 * (DESIGN.md §3), значение — ink-12, зелёный остаётся статусом, а не
 * ценой. Для гостя — честная ссылка на вход, без нуля.
 */

const CoinGlyph = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="8.6" />
    <path d="M9.3 9.3h5.4M9.3 12h5.4M12 7.4v9.2" />
  </svg>
);

const ShopBalance = ({ points, loading, isAuthenticated }) => {
  if (!isAuthenticated) {
    return (
      <section className={styles.strip} aria-label="Баланс баллов">
        <span className={styles.coin} aria-hidden="true">
          <CoinGlyph />
        </span>
        <div className={styles.guest}>
          <p className={styles.kicker}>Баланс баллов</p>
          <p className={styles.guestText}>
            Войдите, чтобы видеть, сколько баллов доступно для заказа.
          </p>
        </div>
        <Link to="/profile" className={styles.link}>
          Войти в профиль
        </Link>
      </section>
    );
  }

  const safePoints = Number(points) || 0;

  return (
    <section className={styles.strip} aria-label="Баланс баллов">
      <span className={styles.coin} aria-hidden="true">
        <CoinGlyph />
      </span>

      <div className={styles.valueBlock}>
        <p className={styles.kicker}>Ваши баллы</p>
        {loading ? (
          <span
            className={styles.skeleton}
            aria-hidden="true"
          />
        ) : (
          <p className={styles.value}>
            <span className={styles.number}>
              {safePoints.toLocaleString("ru-RU")}
            </span>
            <span className={styles.unit}>{pluralizePoints(safePoints)}</span>
          </p>
        )}
        <p className={styles.hint}>
          {loading
            ? "Проверяем баланс…"
            : "Доступно для заказа товаров и услуг ФОЦ"}
        </p>
      </div>

      <Link to="/levels" className={styles.link}>
        Как заработать баллы
      </Link>
    </section>
  );
};

export default ShopBalance;
