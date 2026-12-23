/* BalancePlate.jsx — баланс как ПИЛЮЛЯ-КНОПКА уровня страницы
   (референс F: Ozon / Яндекс Плюс) + монета клуба.
   Ревизия монеты: прежний обод с частыми насечками читался как кронен-
   пробка. Теперь это чеканная монета: узкий гладкий кант, широкое поле,
   диагональный металлический блик (не «купол»), гравированный леге-
   ндарный кант, звёзды-минтмарки и рельеф «львиная лапа» с тенью.
   Оттенки выводятся из бренд-токенов через color-mix — новых цветов нет,
   тёмная тема и гость работают. Пилюля целиком — ссылка в историю баллов. */
import { useId } from "react";
import { Link } from "react-router-dom";
import { formatPoints } from "../../lib/plural";
import styles from "./BalancePlate.module.css";

/* Четырёхлучевая звезда-минтмарк beside the device. */
const starPath = (cx, cy, r = 1.95, ir = 0.6) =>
  `M${cx} ${cy - r}L${cx + ir} ${cy - ir}L${cx + r} ${cy}L${cx + ir} ${cy + ir}` +
  `L${cx} ${cy + r}L${cx - ir} ${cy + ir}L${cx - r} ${cy}L${cx - ir} ${cy - ir}Z`;

/* ── Монета клуба ────────────────────────────────────────────────────
   Слои: кант → поле → блик металла → канавка → легендарный кант →
   звёзды → тень рельефа → рельеф → спекуляры канта → кромка.
   Насечек по окружности НЕТ: именно они давали силуэт крышки. */
const CoinIcon = () => {
  const raw = useId();
  const uid = `coin${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
  const rim = `${uid}-rim`;
  const field = `${uid}-field`;
  const sheen = `${uid}-sheen`;
  const bloom = `${uid}-bloom`;
  const relief = `${uid}-relief`;
  const clip = `${uid}-clip`;

  const paw = (
    <>
      <ellipse
        cx="17.9"
        cy="21.6"
        rx="2.45"
        ry="3.25"
        transform="rotate(-20 17.9 21.6)"
      />
      <ellipse
        cx="21.9"
        cy="19.3"
        rx="2.5"
        ry="3.35"
        transform="rotate(-7 21.9 19.3)"
      />
      <ellipse
        cx="26.1"
        cy="19.3"
        rx="2.5"
        ry="3.35"
        transform="rotate(7 26.1 19.3)"
      />
      <ellipse
        cx="30.1"
        cy="21.6"
        rx="2.45"
        ry="3.25"
        transform="rotate(20 30.1 21.6)"
      />
      <path d="M24 25.4c-4.6 0-7.9 3-7.9 6.1 0 2.6 2.3 4.1 4.9 3.7 2-.3 4-.3 6 0 2.6.4 4.9-1.1 4.9-3.7 0-3.1-3.3-6.1-7.9-6.1Z" />
    </>
  );

  return (
    <svg
      viewBox="0 0 48 48"
      width="48"
      height="48"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Кант catches more light than the field — reads as raised metal. */}
        <linearGradient id={rim} x1="16%" y1="2%" x2="84%" y2="98%">
          <stop offset="0%" stopColor="var(--coin-hi)" />
          <stop offset="34%" stopColor="var(--coin-mid)" />
          <stop offset="68%" stopColor="var(--coin-mid)" />
          <stop offset="100%" stopColor="var(--coin-lo)" />
        </linearGradient>
        <linearGradient id={field} x1="22%" y1="6%" x2="78%" y2="96%">
          <stop offset="0%" stopColor="var(--coin-field-hi)" />
          <stop offset="54%" stopColor="var(--coin-mid)" />
          <stop offset="100%" stopColor="var(--coin-lo)" />
        </linearGradient>
        {/* Диагональный блик прокатанного металла вместо «купола». */}
        <radialGradient id={sheen} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="60%" stopColor="#ffffff" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={bloom} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={relief} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--coin-face-hi)" />
          <stop offset="100%" stopColor="var(--coin-face-lo)" />
        </linearGradient>
        <clipPath id={clip}>
          <circle cx="24" cy="24" r="20" />
        </clipPath>
      </defs>

      {/* Кант: узкое гладкое кольцо, без насечек. */}
      <circle cx="24" cy="24" r="23" fill={`url(#${rim})`} />

      {/* Поле монеты + блик металла (обрезаны по полю). */}
      <circle cx="24" cy="24" r="20" fill={`url(#${field})`} />
      <g clipPath={`url(#${clip})`}>
        <ellipse
          cx="24"
          cy="17"
          rx="23"
          ry="6.4"
          fill={`url(#${sheen})`}
          transform="rotate(-34 24 24)"
        />
        <circle cx="16.5" cy="14.5" r="13" fill={`url(#${bloom})`} />
      </g>

      {/* Канавка между кантом и полем + подсвеченная внутренняя кромка. */}
      <circle
        cx="24"
        cy="24"
        r="20"
        fill="none"
        stroke="var(--coin-lo)"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <circle
        cx="24"
        cy="24"
        r="19.3"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.14"
        strokeWidth="0.7"
      />

      {/* Легендарный кант: двойная гравированная окружность. */}
      <circle
        cx="24"
        cy="24"
        r="17.4"
        fill="none"
        stroke="var(--coin-lo)"
        strokeOpacity="0.3"
        strokeWidth="0.6"
      />
      <circle
        cx="24"
        cy="24"
        r="17"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.1"
        strokeWidth="0.5"
      />

      {/* Минтмарки по бокам_device. */}
      <g fill="#ffffff" fillOpacity="0.3">
        <path d={starPath(10.2, 25.4)} />
        <path d={starPath(37.8, 25.4)} />
      </g>

      {/* Рельеф: тень чеканки, затем сам рельеф. */}
      <g transform="translate(24 24) scale(1.08) translate(-24 -24)">
        <g
          transform="translate(0 -0.5)"
          fill="var(--coin-lo)"
          fillOpacity="0.5"
        >
          {paw}
        </g>
        <g transform="translate(0 -1.5)" fill={`url(#${relief})`}>
          {paw}
        </g>
      </g>

      {/* Спекуляр по верхнему-левому канту и контровой свет снизу. */}
      <path
        d="M4.93 13.86A21.6 21.6 0 0 1 17.33 3.46"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.5"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M43.07 34.14A21.6 21.6 0 0 1 30.67 44.54"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Кромка: отделяет монету от подложки в обеих темах. */}
      <circle
        cx="24"
        cy="24"
        r="23"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="0.7"
      />
    </svg>
  );
};

const ChevronIcon = () => (
  <svg
    className={styles.chevron}
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

const BalancePlate = ({
  points,
  loading = false,
  isAuthenticated = true,
  to = "/profile?tab=points",
}) => {
  if (!isAuthenticated) {
    return (
      <Link
        to="/profile"
        className={`${styles.plate} ${styles.plateGuest}`}
        aria-label="Войти, чтобы видеть баланс баллов"
      >
        <span className={styles.coin} aria-hidden="true">
          <CoinIcon />
        </span>
        <span className={styles.text}>
          <span className={styles.kicker}>Ваш баланс</span>
          <span className={styles.value}>Войти</span>
        </span>
        <ChevronIcon />
      </Link>
    );
  }

  const safePoints = Number(points) || 0;

  return (
    <Link
      to={to}
      className={styles.plate}
      aria-label={
        loading
          ? "Баланс баллов: проверяем. Открыть историю баллов"
          : `Баланс: ${formatPoints(safePoints)}. Открыть историю баллов`
      }
    >
      <span className={styles.coin} aria-hidden="true">
        <CoinIcon />
      </span>
      <span className={styles.text}>
        <span className={styles.kicker}>Ваш баланс</span>
        {loading ? (
          <span className={styles.checking}>
            <span className={styles.skeleton} aria-hidden="true" />
            <span className={styles.srOnly}>Проверяем…</span>
          </span>
        ) : (
          <span className={styles.value}>{formatPoints(safePoints)}</span>
        )}
      </span>
      <ChevronIcon />
    </Link>
  );
};

export default BalancePlate;
