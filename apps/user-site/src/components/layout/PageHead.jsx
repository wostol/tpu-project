import React from "react";
import styles from "./PageHead.module.css";

/**
PageHead — ОТКРЫТАЯ заголовочная полоса страницы (контракт полосы, DESIGN v4).

Контракт (согласован после аудита двух фреймов):
• полоса отвечает «где я», а не «что у меня»: никаких крошек, счётчиков,
  чипов-метрик и кнопок внутри полосы — счётчики живут на таба/контролах
  ниже, описание-справка уезжает в контент/«Правила и уровни»;
• три слота, ≤5 информационных единиц:
    1) идентичность — eyebrow (реальные данные: сезон, раздел) + H1;
    2) поддержка — короткий lead (≤90 знаков) ИЛИ meta-узел, либо пусто;
    3) объект страницы справа — пилюля баланса / офлайн-статус, либо пусто;
• бюджет высоты: ≤140px desktop, ≤120px phone (eyebrow на phone скрыт —
  контекст дублируют табы и сезонные заголовки);
• табы и тулбары рендерятся СТРОГО вне полосы, отдельным блоком ниже;
• поверхность — открытая полоса на канве ground, закрытая волоском снизу
  (banding §2.1: head = ground-полоса, контент ниже = panel-карточки).
  Никакой карточки/градиента-подложки: полоса не «парит» и не спорит
  с панелями ниже.

Типографика §3.3: H1 40/44 → 32/40 (tablet) → 28/36 (phone), ink-13, 700,
трекинг −0.02em; lead — body 16/24 → 15/24 (phone), ink-11, мера ≤52ch;
eyebrow — label 13/20 → 15/22, 700, +0.08em, uppercase, brand-ink.
Тёмная тема: все цвета — семантические токены (§2.8.2), флип автоматический;
harдкодов и градиент-подложек нет, поэтому полосы §2.9.5/high-contrast
не требуют отдельных деградаций.
Пропы: eyebrow, title, lead, aside (объект справа), meta (узел под lead),
id (для aria-labelledby страницы), children (вне полосы не используются —
табы/тулбары страница ставит следом).
*/
const PageHead = ({ eyebrow, title, lead, aside, meta, id, children }) => (
  <header className={styles.band}>
    <div className={styles.main}>
      {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
      <h1 className={styles.title} id={id}>
        {title}
      </h1>
      {lead ? <p className={styles.lead}>{lead}</p> : null}
      {meta ? <div className={styles.meta}>{meta}</div> : null}
    </div>
    {aside ? <div className={styles.aside}>{aside}</div> : null}
    {children}
  </header>
);

export default PageHead;
