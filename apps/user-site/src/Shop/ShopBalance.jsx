import { Link } from "react-router-dom";
import styles from "./ShopBalance.module.css";
import { formatPoints, pluralizePoints } from "../lib/plural";

/**
ShopBalance v2 — строка баланса над витриной (tokens v3.1.1).
· Глиф-монета перерисован начисто: две концентрические окружности,
  один stroke 1.4 (§0.15 «один набор, один stroke»), без лишних
  штрихов прежнего знака.
· Значение баланса — зелёным акцентом, в одну краску с «Доступно»
  в профиле: var(--color-accent-text) (light #0e7a2a, 5.28:1 на
  ground; dark #86e2a0). Зелёный здесь — маркер валюты пользователя,
  единообразный на обеих поверхностях баланса.
· Все цвета и линии — семантические токены v3: hairline 0.5px
  var(--line-soft), чернила ink-10, скелетон на --skeleton-from/to/
  duration (§6.9), фокус var(--focus-ring) шириной var(--focus-ring-width).
· Числа tabular-nums, кегли из пар px (32/40 · 13/20), трекинг ярлыков
  +0.08em (§3). Три состояния: гость, загрузка профиля, баланс.
*/

/* Монета-жетон: контур + внутреннее кольцо. Никаких лишних черт:
   прежний знак рисовал поверх круга две перекладины и стойку. */
const CoinGlyph = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="3.75" />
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
          <span className={styles.skeleton} aria-hidden="true" />
        ) : (
          <p className={styles.value}>
            <span className={styles.number}>{formatPoints(safePoints)}</span>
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
