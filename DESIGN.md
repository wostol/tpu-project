# DESIGN.md v2.0 — дизайн-система «Спортивный клуб ТПУ»

> **Версия:** 2.0 · 18.12.2026 · ветка `my-refactor-branch` (HEAD `736db29`)
> **Источники:** брендбук ТПУ (слайд «Цветовое решение») + аудит фактического кода
> `apps/user-site` + правила двух школ: **tactile-design** (роли, слои, тактильность) и
> **ui-ux-pro-max** (гейты доступности, WCAG 2.2, паттерны, чек-лист перед мержем).
>
> v1.0 была описанием палитры и анти-паттернов. v2.0 описывает **систему roles**: каждая
> величина получает роль (ground / panel / raised / well / overlay, ink-1…ink-12, hue-3…hue-11)
> и проверенный гейт. Числа в этом документе посчитаны скриптом по реальному коду ветки
> (`contrast.py`, `grep`), а не взяты из рекомендаций.
>
> **Как использовать.** Разделы 1–2 — источник правды о цвете. 3 — типографика. 4 — форма и
> elevation. 5 — моушн. 6 — состояния. 7 — семантика и доступность. 8 — телефон. 9 —
> стоп-лист. 10 — канонический блок токенов (готов к вставке). 11 — миграция. 12 — решения,
> которые ещё не приняты.

---

## 0. Чем v2.0 отличается от v1.0

| #   | v1.0 говорило                                 | Что говорит школа                                                                             | Решение v2.0                                                                                                                  | Факт в коде (проверено)                                                                                                                                             |
| --- | --------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `--color-focus: #003466`, rule в `base.css`   | фокус — нейтральный ink-10, никогда статусный hue                                             | один глобальный нейтральный ring; brand-фокус запрещён                                                                        | 34 правила focus в **10 разных цветах**; глобальное правило существует, но scoped только к `.page-home, .page-levels` (`base.css:14`); `index.css` — 0 правил focus |
| 2   | `--rule-hair: 1px`                            | структурная линия — **0.5px**                                                                 | `--rule-hair: 0.5px`                                                                                                          | 6 мест `1.5px`, 10 мест `2px`, 11 линий на ad-hoc rgba                                                                                                              |
| 3   | disabled `opacity: .55`                       | ui-ux-pro-max: opacity 0.38–0.5; tactile: tint fill + faint ink, **never opacity**            | побеждает tactile: disabled = `ink-3` fill + `ink-10` text + `cursor: not-allowed`                                            | 21 место — disabled через opacity; 44 `!important` (2 — в Cart, чтобы победить собственный hover)                                                                   |
| 4   | веса 300/400/700                              | один UI-вес — тот, при котором Kontora читается solid при 13px                                | UI-вес = **700** до 15px; 400 — только абзац ≥16px; 300 — только display ≥36px                                                | 62 места `font-weight: 500/600` — Kontora их не имеет, браузер синтезирует                                                                                          |
| 5   | line-height ratios (1.05/1.1/1.2/1.6)         | ui-ux-pro-max §6: 1.5–1.75 для body; tactile: пары в px                                       | пары px: 13/20, 14/21, 16/24, 20/28, 24/32, 32/40                                                                             | 16 ad-hoc ratio в модулях                                                                                                                                           |
| 6   | тени «с синей подкраской», blur 24–48px       | crisp ring + tight drop; никаких больших мягких blur; dark drop — чёрный                      | лестница button→table→card→menu→modal; бренд-тень только как glow, не как elevation                                           | `backdrop-filter` 38 мест; blur-тени 24-рядные в Shop/Cart                                                                                                          |
| 7   | радиусы 4/8/12/16/999                         | ladder 6 → 8 → 12 → 14 → 999                                                                  | `--r-control 6, --r-surface 8, --r-card 12, --r-sheet 14, --r-pill 999`                                                       | `--radius-card: 0px` в `tokens.css` — жанровое исключение лендинга, оформляется явно                                                                                |
| 8   | минимальный кегль 12px                        | desktop floor 13px, phone floor 15px, поля 16px (iOS автозум)                                 | floor = 13/15                                                                                                                 | 6 мест ниже пола (10px и 11px); `(pointer: coarse)` — **0** во всех файлах                                                                                          |
| 9   | зелёный = акцент и успех; navy = бренд и info | один hue — один смысл; при конфликте побеждает статус                                         | зелёный = статус; цена уходит в нейтральный ink-12; info-оттенок либо получает свой hue, либо исчезает                        | `#1266b3` и `#003466` — один hue (Δ0.4°); четвёртый hue `#1a73e8` в Shop                                                                                            |
| 10  | «тёмная тема не планируется»                  | если тёмных поверхностей нет — правило остаётся; если есть — elevation проектируется отдельно | navy-поверхности получают dark-рецепт: solid 0.5px outline + tight black drop; тень не может быть единственным признаком слоя | `prefers-color-scheme` — 0 файлов (это решение, а не баг, но оно должно быть записано как правило)                                                                  |
| 11  | press `translateY(1px)`                       | press = `scale(.97)`, 150ms; мелкие цели сжимаются сильнее                                    | `--press: scale(.97)`                                                                                                         | 11 мест `translateY(1px)`, `transition: all` 24 места                                                                                                               |
| 12  | —                                             | WCAG 2.2: focus не закрыт persistent UI, area + 3:1 state contrast                            | `scroll-padding-top: var(--header-h)` + rule-гейт фокуса                                                                      | правило есть только в scoped base.css                                                                                                                               |
| 13  | —                                             | семантика: tablist без panel, списки, live regions, modal focus management                    | обязательный чек-лист раздела 7                                                                                               | `aria-controls` 11 мест, `tabpanel` 3, `aria-modal` 8 — но `SizeTableModal` без trap и без возврата фокуса                                                          |
| 14  | z-лестница                                    | то же                                                                                         | лестница без изменений                                                                                                        | 19 разных литералов z-index (998…1300)                                                                                                                              |
| 15  | —                                             | иконки: один набор, один stroke; декоративная иконка — `aria-hidden`                          | глифы ProductGlyph: один stroke 1.4, decorative без label                                                                     | stroke 1.2 vs 1.4; `role="img" aria-label={name}` дублирует название товара                                                                                         |
| 16  | 361 уникальный цвет                           | семантические токены, не raw hex в компонентах                                                | per-component hex запрещён                                                                                                    | пересчёт: 198 уникальных 6-значных hex, 624 occurrences в CSS + 64 в JSX, 73 inline-стиля                                                                           |

---

## 1. Фундамент бренда

### 1.1. Философия (из брендбука)

Основной цвет — **синий** (`#003466`). Характер интерфейса: спокойная уверенность, ровно одна
залитое действие на экране, зелёный — сигнал, а не отделка, чёрный и белый — служебные.

### 1.2. Роли hues (единственное изменение в бренд-части)

Правило школы: **нейтральный цвет несёт структуру, hue несёт только смысл**. Один hue — один
смысл. При конфликте победиst статус.

| Hue                      | Роль                       | Разрешено                                                               | Запрещено                         |
| ------------------------ | -------------------------- | ----------------------------------------------------------------------- | --------------------------------- |
| navy `#003466`           | идентичность               | CTA, шапка, заголовки лендинга, active-плашка                           | как info-статус, как фокус-кольцо |
| green `#28be46`          | статус успеха              | бейдж-заливка с navy-текстом, `hue-11 #156525` как текст, live-действия | как цена; как фокус-кольцо        |
| red `#d64545`            | danger                     | text `#9b2c2c`; solid только в финальном confirm-диалоге                | как primary-кнопка на экране      |
| amber `#b9821f`          | warning/платёжеспособность | text `#6b4f0e`                                                          | как «обещание»/декор              |
| нейтральный (ink ladder) | структура, иерархия        | всё остальное, включая цены и цифры                                     | —                                 |

Цены и баллы — **ink-12**, размер несёт иерархию. Зелёный остаётся статусом.
`#1266b3`/`#286090`/`#0056b3` — тот же hue, что бренд: их роль — ссылки, не info-статус.

### 1.3. Шрифт

Kontora, только 300/400/700 (фактически три файла: `Kontora_thin`, `Kontora`, `Kontora_bold`).
Второй шрифт не подключается. Фолбэк-стек должен держать кириллицу
(`-apple-system, Segoe UI, Roboto` — держат; `Georgia, Times New Roman` в display-стеке —
проверить на кириллический coverage перед тем, как объявлять его canonical).

---

## 2. Палитра как роли

### 2.1. Поверхности

| Роль            | Light              | Значение                                            |
| --------------- | ------------------ | --------------------------------------------------- |
| Ground (parent) | `--surface-ground` | `#f6f8f7` (project paper)                           |
| Panel           | `--surface-panel`  | `#fbfcfb`                                           |
| Raised          | control/card       | panel + 1px ring + crisp drop                       |
| Well            | поля               | `ink-3` fill, без рамки; focus углубляет до `ink-4` |
| Overlay         | модалка/menu       | panel + `--shadow-menu` / `--shadow-modal`          |

### 2.2. Нейтральная лестница (12 шагов, производна от own paper hue)

Проверено на `--surface-panel` (`#fbfcfb`) и `--surface-ground` (`#f6f8f7`).

| Step   | HEX      | vs paper | Роль                                               |
| ------ | -------- | -------- | -------------------------------------------------- |
| ink-1  | `fbfcfb` | 1.00     | panel                                              |
| ink-2  | `f4f7f5` | 1.05     | ground                                             |
| ink-3  | `ecf0ed` | 1.12     | fill (well, disabled)                              |
| ink-4  | `e4eae6` | 1.19     | fill (focus-well)                                  |
| ink-5  | `dbe3df` | 1.27     | fill strong                                        |
| ink-6  | `c9d3cf` | **1.49** | hairline (gate ≥1.35) ✓                            |
| ink-7  | `bcc6c2` | 1.70     | strong line / ring                                 |
| ink-8  | `a9b4b0` | 2.07     | line on tint                                       |
| ink-9  | `6f7a76` | 4.32     | faint — только ≥3.0 role (иконка, large), НЕ текст |
| ink-10 | `616c68` | 5.30     | meta text ✓, focus ring ✓                          |
| ink-11 | `4a5551` | 7.54     | secondary text ✓                                   |
| ink-12 | `1b241f` | 15.48    | strong text / цифры / цены ✓                       |

Текущие `--color-rule #d6e0e3` (1.31/1.16) и `--color-gray-bg` (1.18) гейт **не проходят** —
это главная причина, почему линии в Shop/Cart не читаются как линии.

### 2.3. Статусные пары (проверено)

| Статус        | fill (hue-3)    | edge (hue-6)    | solid (hue-9)                                               | text (hue-11) | text on paper | text on its tint |
| ------------- | --------------- | --------------- | ----------------------------------------------------------- | ------------- | ------------- | ---------------- |
| success       | `d4f2da`        | `a5e4b1` (1.42) | `28be46` (2.39 — только заливка, обязана иметь своё кольцо) | `156525`      | 6.99 ✓        | 6.00 ✓           |
| danger        | `f7dada`        | `eeb1b1` (1.77) | `d64545` (4.26)                                             | `9b2c2c`      | 7.32 ✓        | 5.73 ✓           |
| warning       | `fdf6e7`        | `e8d4a4` (1.42) | `b9821f` (3.25)                                             | `6b4f0e`      | 7.43 ✓        | 7.10 ✓           |
| link/identity | `ccd6e0` (1.43) | `94aabe` (2.33) | `003466`                                                    | `003465`      | 12.16 ✓       | 8.49 ✓           |

### 2.4. Navy-поверхности

Лестница глубин `#00162e → #001d3a → #002a52 → #003466`; текст — лестница белил
(100% 12.48 · 90% 10.40 · 74% 7.48 · 62% 5.72 · 50% 4.27). Линия на navy: white 18% = 1.70 ✓.
Elevation на navy: solid 0.5px outline (3 шага выше fill) + tight black drop — **тень сама по
себе не является признаком слоя**.

### 2.5. Чёрный брендбука

Факт: чистый `#000000` в коде **не используется ни разу** как цвет; он существует только как
alpha-чернила (22 места `rgba(0,0,0,α)`) и как `<meta name="theme-color" content="#000000">`
в `index.html`. То есть роль у чёрного есть, но она неформализована.

Гейты: black на paper **20.42**, на ground **19.69**, на white **21.00** — но на navy
**1.15–1.68** ✗ (не проходит ни один гейт). В лестнице чернил чёрный уже представлен шагом
`ink-12 #1b241f` (15.48); чистый чёрный — это не шаг, а обрыв (15.48 → 20.42 = скачок в 1.32
против соседних шагов). Поэтому честное место для него — **13-я ступень `#101513` (17.93)**
и сам `#000000` как верхняя ступень для самых сильных ролей.

Разрешённые роли чёрного:

1. **Display и фигуры ≥32px** — `ink-13` или `--brand-black`; это и есть брендовый вид
   крупных цифр и заголовков (Kontora Thin/Black в брендбуке именно для этого).
2. **Drop и scrim на тёмных поверхностях** — `rgba(0,0,0,.5)` и `rgba(0,0,0,.9)`. Здесь
   бренд-чёрный легален по определению: drop всегда темнее parent.
3. **Print/export** (сертификаты, DOCX, мерч) — `#000000` остаётся print-каноном; на экране
   его выражение — near-black шаг.

Запрещено: UI-текст ниже 32px, структурная линия (роль `ink-6`/`ink-7`), фон, фокус-кольцо
(никогда hard-coded dark alpha), любой чёрный на navy.

Именно вход нейтральной верхней ступени чинит текущий конфликт: в Shop/Cart body-текст — это
`--color-text-primary #003466`, то есть hue несёт структуру, что противоречит правилу
«hue carries meaning only».

**Отдельное решение (нужен владелец):** tactile-каноном primary является near-black action.
Вариант A — primary остаётся navy (брендбук прямо назначает синий брендовым и CTA),
чёрный живёт в трёх ролях выше. Вариант B — primary = near-black (21:1 с белым), тогда navy
отступает в identity-only (заголовки, active-плашка, ссылки), и на светлой поверхности
остаётся ровно одна залитая кнопка. v2.0 по умолчанию — вариант A.

---

## 3. Типографика

- **Один UI-вес:** Kontora читается solid при 13px только в 700 → UI (кнопки, метки, значения) =
  weight token `--weight-ui`. 400 — абзац от 16px. 300 — display от 36px. Значения 500/600 — ошибка.
- **Пары «кегель/высота строки» в px:** 13/20 · 14/21 · 16/24 · 20/28 · 24/32 · 32/40.
  На navy +2px к высоте строки. Ratio запрещены как способ задать интерлиньяж.
- **Floors:** desktop 13px, phone 15px, поля 16px на touch.
- **Иерархия** = размер + шаг чернил (12 → 11 → 10), никогда bold и никогда цвет.
- **Числа:** `font-variant-numeric: tabular-nums` обязателен для баллов, цен, остатков, счётчиков,
  таблицы размеров, таймеров; цифры ≥6 знаков — compact; отсутствующее значение — en dash.
- Трекинг: display −0.02em, labels +0.08em, button labels −0.01em.
- Мера: абзац ≤65ch (mobile 35–60), лид ≤52ch. Перенос важнее truncation; при truncation —
  tooltip и доступность полного текста для клавиатуры.
- Один typeface в таблице; mono — только machine-значения.

---

## 4. Форма, линия, elevation

- **Hairline = 0.5px** для каждой структурной линии. `--rule-hair: 0.5px`,
  `--line = ink-7` (1.70), `--line-soft = ink-6` (1.49). 1px/1.5px/2px — только фокус-кольцо
  (2px) и кольцо badge (its own colour).
- **Радиусы:** control 6 · surface 8 · card 12 · sheet 14 · pill 999. Внутренний радиус =
  внешний минус border. Двойные рамки запрещены. Лендинг-жанр «Persuade» может остаться flat
  (`radius 0, no shadow`), но это должно быть объявлено как исключение жанра, а не как состояние токена.
- **Тени (crisp, нейтральные):**
  `--shadow-button: 0 0 0 1px ring + 0 1px 2px rgb(ink/.12)` ·
  `--shadow-table: + 0 2px 3px -1px` · `--shadow-card: + 0 3px 4px -2px` ·
  `--shadow-menu: + 0 4px 8px -4px` · `--shadow-modal: + 0 6px 8px -4px`.
  Бренд-синяя тень допускается только как glow ≤8% и только на accent-CTA.
- **Свотч/мини-фигура** обязана иметь собственную границу независимо от цвета:
  `0.5px solid ink-7` (белый товар на белой карточке иначе исчезает).
- **Z-лестница** без изменений (base 1, raised 10, dropdown 100, sticky 200, nav 300, modal 400,
  toast 500, tooltip 600). Новый литерал z-index — ошибка ревью.
- Blur — только признак dismissed background (модалка, sheet), не декор.

---

## 5. Моушн

- Кривая `cubic-bezier(.23, 1, .32, 1)` для всего, что вызвал пользователь; ease-in — только на
  exit; linear — только спиннер и progress.
- Длительности: hover 150ms (только цвет, только fine pointer), press `scale(.97)` 150ms
  (22px-цели — .92, карточки — .99), menu in 150 / out 120, modal in 240 / out 200,
  sheet up 320 / down 200. Exit короче enter (60–70%).
- Анимировать только `transform` и `opacity` (+ `grid-template-rows: 0fr→1fr`).
  `transition: all` — запрещён. Keyframes на том, что может быть перетриггерен, — запрещены.
- Stagger 30–50ms на элемент, суммарно ≤500ms; анимация не должна блокировать ввод и должна быть
  прерываемой; rapid state changes — set final state explicitly.
- `prefers-reduced-motion`: travel/blur/scale → crossfade 150–200ms; функциональные индикаторы
  (progress, spinner) сохраняются. Правило должно быть глобальным, а не scoped к лендингу.

---

## 6. Состояния и компоненты

Восемь состояний обязательны у каждого контрола: default · hover (color only) ·
**focus-visible** (2px `--focus-ring`, offset 2px, contrast ≥3.0, не закрыт persistent UI) ·
press (`scale(.97)`) · disabled (`ink-3` fill + `ink-10` text + `cursor: not-allowed`, не opacity) ·
loading (label меняется на spinner в той же кнопке) · error (1px red-11 ring как box-shadow +
message 12/16 под полем, `aria-describedby`) · success.

- **Одна primary на поверхности**; destructive никогда primary — white trigger с red-11 text,
  solid red-9 только внутри confirm-диалога.
- Heights: 36 desktop / 44 phone / 32 compact / 28 pills / 24 inline / 22 row icons / 20 badges.
- Padding: 12–14px по стороне; сторона с иконкой на 2px плотнее.
- Lists: 5–6 строк, дальше pager или «Показать все»; pager — под карточкой, не внутри.
- Field — well (fill, no border). Label — видимый всегда; placeholder — пример, не label.
- Forms: validate on blur; error остаётся, пока исправлена; поле не сбрасывается после failed
  submit; submit не disabled заранее — только во время запроса; error summary вверху формы,
  focus на неё после failed submit, ссылки на поля; undo вместо confirm для низкорисканного
  удаления; confirm — только для необратимого и дорогого.
- Toast: один, bottom centre, tinted pill, `aria-live="polite"`, не для copy; авто-dismiss 3–5s;
  не должен перетягивать фокус.
- Modal: 620 default / 460 confirm, focus move on open + trap + Esc + возврат на opener,
  `aria-modal`, `inert` на фоне, lock scroll; на phone — bottom sheet с grab handle.
- Table: 38px rows, 0.5px frame и разделители, `--shadow-table`, все ячейки left,
  header и первая колонка ink-12, прочие cells ink-10/ink-11 по гейту, tabular figures,
  status = dot + text, `aria-sort` если сортируется.
- Empty/failed: одна панель, две строки (что отсутствует, что делать), одна secondary «Повторить».
- Иконки: один набор, один stroke, sizes как токены; decorative — `aria-hidden="true"`,
  meaningful — text alternative; icon-control — accessible name + state.

---

## 7. Семантика и доступность (гейты)

- Текст, который нужно прочитать, чтобы действовать: ≥4.5:1 (large 3:1). Faint-чернила ≥3.0 только
  как non-text role. UI-компонент/граница: ≥3.0. Focus-ring: ≥3.0 и **не статусный hue**.
- WCAG 2.2: focus не скрыт sticky/persistent UI (`scroll-padding-top: var(--header-h)`),
  area + 3:1 state contrast; web target 24×24 CSS px, touch 44×44 pt; drag и hover должны иметь
  клавиатурную альтернативу; zoom не отключается.
- `tablist` — только с `aria-controls` + `role="tabpanel"` + `id`; иначе это `radiogroup`.
- Списки — `role="list"`/`listitem`; счёт (корзина, позиции) — live region, полный контекстный
  текст, без перемещения фокуса.
- `radiogroup`/`radio` — roving tabindex, `aria-checked`.
- Числовые таблицы: `th scope="col"`, tabular figures.
- Heading-иерархия последовательная, h1→h6 без пропусков; skip-link; tab order = visual order.
- Состояние маршрута: после перехода focus на main region.
- Статус никогда только цветом.
- Декоративный глиф не должен называть объект, который рядом написан текстом.

---

## 8. Телефон

- 768px = phone; `(pointer: coarse)` — отдельные правила, 44pt цели.
- Text floor 15px, поля 16px, gutters 20px, действия full-width stacked, dialog → sheet.
- Ничего, что существует только на hover; hover-стили не должны «прилипать» на touch.
- Safe areas для fixed header/footer/CTA bar; scroll content не скрыт за fixed bars; `min-h-dvh`.
- Landscape поддерживается; адаптивные gutters по breakpoint.

---

## 9. Стоп-лист (фактические находки, пересчитаны на `736db29`)

- 34 правила focus в 10 цветах; глобального правила нет (scoped к лендингу).
- 24 `transition: all`; 43 keyframes; 16 ad-hoc line-height; 14+ брейкпоинтов.
- 44 `!important`; 38 `backdrop-filter`; 21 disabled через opacity; 11 линий на ad-hoc rgba.
- 19 разных z-index-литералов (998–1300).
- 62 мест весов 500/600; 6 мест кегля ниже пола; 0 `(pointer: coarse)`; 0 `prefers-color-scheme`.
- 198 уникальных hex, 624 occurrences в CSS + 64 в JSX, 73 inline-стиля.
- `src/component/` — 35 файлов, 15 байт-идентичных дублей живого `src/components/`;
  корневые `index.html`/`index.css` (Tailwind-прототип), `Profile.zip`, `mocks/user copy.json`,
  `image/lion/* copy.png`.
- `Shop/ShopPage.module.css`: 25 мёртвых классов (~209 строк) и 40 классов, объявленных дважды.
- Мёртвые токены: 55 из 197; три параллельных набора имён (`--font-size-*`/`--text-*`,
  `--spacing-*`/`--space-*`, `--border-radius-*`/`--r-*`); Bootstrap-наследие `--color-error #721c24`;
  алиас `--font-outlier`.
- Из школ, дополнительно к v1.0: grey filled button в light mode, больше одного coloured fill на
  поверхности, big soft blur, lit top edge, outline >0.5px, shadow легче parent, hierarchy через
  bold или colour, hover-only info, animation на keyboard/drag/resize/figures, transition без
  reduced-motion path, scaling from 0, keyframe на re-triggerable element, opacity <0.2 как
  состояние, «Step 1 of 4» над progress bar, warning icon перед заголовком alert, Title Case labels,
  три точки вместо «…», em dash в UI-тексте, tick на выбранном пункте меню, один highlight,
  скользящий между строками.

---

## 10. Канонический блок токенов

Готов к вставке: [design-tokens-v2.css](/home/temp/Documents/deepseek-harness/default-workspace/design-tokens-v2.css).
Легаси-имена `index.css` — алиасы на канон на время миграции, затем удаляются.

---

## 11. Миграция

1. **Сразу, безопасно:** `#003465→#003466`, `#29BE46→#28BE46`, `99px→999px`, пустая `;`,
   веса 500→400/600→700, `--rule-hair 1px→0.5px`, глобальная focus-rule (unscope из base.css),
   disabled без opacity, `transition: all` → explicit props.
2. **Роли, а не цвета:** `--color-gray-bg` делится на `--line` и `--fill`; цены и баллы переходят
   на `--type-strong`; статус-пары (green/red/amber) пересчитываются по таблице 2.3.
3. **Чистка:** `src/component/`, корневые `index.html`/`index.css`, дубли, мёртвые классы Shop,
   мёртвые токены.
4. **Пофайловый переезд модулей** (один файл — один PR): Events → Shop → Bag → Profile → pages.
   Параллельно: z-index → лестница, кривые, брейкпоинты, phone rules.
5. **Правила ревью (постоянно):** новый CSS — без hex вне tokens-блока, без px-кеглей вне шкалы,
   без `transition: all`, без z-index-литералов, без весов 500/600, без структурной линии >0.5px,
   без opacity-disabled, без фокус-кольца статусного hue. Pre-delivery checklist раздела 12 — обязателен.

---

## 12. Чек-лист перед мержем

- [ ] Контраст: все пары из 2.2/2.3; non-text UI ≥3.0; focus ≥3.0 и нейтральный.
- [ ] Focus: 2px, offset 2px, виден на ground, well и navy; не закрыт sticky UI.
- [ ] Восемь состояний у каждого контрола; disabled не через opacity.
- [ ] Press `scale(.97)` 150ms; hover 150ms цвет; exit короче enter; reduced-motion path.
- [ ] Hairline 0.5px; свотч имеет собственную границу.
- [ ] Один UI-вес; pairs px; tabular-nums на числах.
- [ ] Phone: 15px floor, 16px поля, 44pt цели, 20px gutter, sheet вместо dialog.
- [ ] Семантика: list/listitem, tablist+panel, radiogroup+roving tabindex, modal focus trap +
      возврат фокуса, `aria-live`, `aria-sort`, skip-link, tab order = visual order.
- [ ] Forms: label всегда, error под полем + `aria-describedby`, validation on blur,
      error stays until fixed, submit disabled только в flight, undo вместо confirm где можно.
- [ ] Toast: один, `aria-live`, не для copy, не перетягивает фокус.
- [ ] Проверено на 375px и в landscape; worst-case data; truncation с tooltip.
- [ ] Если объявляется dark theme — dark elevation проверен отдельно, state contrast parity.

---

## 13. Решения, которые ещё не приняты (нужен владелец)

1. **Zелёный или цена.** Кто получает нейтральный: если цена остаётся зелёной (бренд-обещание),
   статус-статус переезжает на другой hue — и vice versa. v2.0 по умолчанию: цена нейтральная.
2. **Flat-жанр лендинга.** Оставить `radius 0, no shadow, no dark` как документированное исключение
   жанра Persuade — или унифицировать с product-лестницей. Сейчас `--radius-card: 0px` и
   `--shadow-card: none` живут в одном `:root` с product-токенами, это конфликт.
3. **Тёмная тема.** «Не планируется» — нормальное решение, но тогда нужно явно записать, что
   navy-поверхности используют dark-elevation-рецепт (outline + black drop), а не тени.
4. **Info-статус.** Либо у него появляется свой hue, distinct от brand, либо роль исчезает.
5. **Дубли `src/component/`** и 26 неиспользуемых ассетов — удалить или оставить как источник
   фактов для DOCX.
