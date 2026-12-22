import React from "react";
import styles from "./PageHead.module.css";

/**
 * PageHead — ОБЩИЙ КОНЦЕПТ заголовочной зоны страницы (DESIGN v4 §3.3).
 *
 * Правило, утверждённое для всех страниц приложения («Мероприятия»,
 * «Магазин», «Корзина», «Мои мероприятия» …):
 *   1. Страница открывается карточкой-полосой PageHead:
 *      слева — H1 «Название страницы» + краткое описание (что здесь
 *      можно сделать), справа — объекты уровня страницы (баланс
 *      баллов, статус офлайн и т.п.).
 *   2. PageHead стоит первым в .container-page, поэтому заголовок
 *      выровнен по контейнеру шапки: боковые отступы страницы
 *      совпадают с отступами шапки на любом брейкпоинте.
 *   3. H1 — 40/32/28 по лестнице §3.3 (desktop/tablet/phone), ink-13,
 *      вес 700; лид — 16/24 ink-11 ≤52ch. Никаких других паттернов
 *      подписи страницы не заводим — только этот.
 *
 * Проп `aside` — необязательный узел справа (баланс и др.); `meta` —
 * необязательный узел под лидом (бейджи, live-строки).
 */
const PageHead = ({ title, lead, aside, meta, id, children }) => (
  <header className={styles.pageHead}>
    <div className={styles.main}>
      <h1 className={styles.title} id={id}>
        {title}
      </h1>
      {lead ? <p className={styles.lead}>{lead}</p> : null}
      {meta}
    </div>
    {aside ? <div className={styles.aside}>{aside}</div> : null}
    {children}
  </header>
);

export default PageHead;
