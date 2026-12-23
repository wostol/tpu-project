import { useEffect, useRef, useState } from "react";
import styles from "./PickupMap.module.css";

/**
 * PickupMap — реальная карта Яндекс (JS API 2.1) с метками точек выдачи.
 *
 * Контракт данных — GET /api/shop/pickup-points (Э5/D17):
 *   { id, name, address, hours?, contact?, responsible? }
 * Бэкенд координаты точек не хранит — метки ставятся ГЕОКОДИРОВАНИЕМ
 * по адресу (ymaps.geocode), т.е. карта настоящая, а не схема: позиции
 * точек соответствуют реальным улицам Томска.
 *
 * Поведение:
 *   • скрипт API подгружается лениво (только когда карта на экране) и
 *     один на приложение; ключ — VITE_YANDEX_MAPS_API_KEY (не обязателен
 *     для dev, обязателен для продакшена — см. .env.example);
 *   • пины пронумерованы = номера строк списка; клик по пину выбирает
 *     точку и открывает балун (адрес · часы · контакт);
 *   • выбранная точка — пин глубже (brand-deep) с белым кольцом; строка
 *     списка дублирует выбор (не только цветом — бейдж «Выбрана»);
 *   • hover/фокус в списке подсвечивает пин (hot-состояние) и наоборот;
 *   • колесо мыши НЕ захватывается картой при прокрутке страницы
 *     (scrollZoom выключен) — карта не «съедает» скролл корзины;
 *   • деградация честная: API не загрузился / адрес не геокодировался —
 *     панель с причиной и «Повторить»; список точек под картой остаётся
 *     единственным источником выбора (карта — иллюстрация к нему).
 *
 * Доступность: карта — декоративное дублирование списка (пины не
 * фокусируются с клавиатуры); выбор доступен кнопками-строками списка,
 * карта помечена aria-hidden, у обёртки — sr-подпись.
 */

/* ── Ленивая загрузка JS API 2.1 (один инъект на приложение) ─────────── */

let loaderPromise = null;

const loadYmaps = () => {
  if (typeof window !== "undefined" && window.ymaps) {
    return Promise.resolve(window.ymaps);
  }
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const key = import.meta.env.VITE_YANDEX_MAPS_API_KEY;
    script.src =
      "https://api-maps.yandex.ru/2.1/?lang=ru_RU" +
      (key ? `&apikey=${encodeURIComponent(key)}` : "");
    script.async = true;
    script.onerror = () => reject(new Error("network"));

    const timer = window.setTimeout(
      () => reject(new Error("timeout")),
      15_000,
    );

    script.onload = () => {
      if (window.ymaps) {
        window.ymaps.ready(() => {
          window.clearTimeout(timer);
          resolve(window.ymaps);
        });
      } else {
        window.clearTimeout(timer);
        reject(new Error("no-ymaps"));
      }
    };

    document.head.appendChild(script);
  }).catch((err) => {
    // Неудача не кэшируется — кнопка «Повторить» перезапускает загрузку.
    loaderPromise = null;
    throw err;
  });

  return loaderPromise;
};

/* ── Геокодер с кэшем по адресу (не дёргаем повторно) ─────────────────── */

/*
 * Встроенные координаты известных точек выдачи (засев D17, Томск;
 * координаты — OpenStreetMap: Главный корпус ТПУ и Спортивный
 * комплекс ТПУ). Зачем: без API-ключа геокодер Яндекса отвечает
 * 401 Unauthorized, тогда как тайлы и сама карта работают. Со ключом
 * (VITE_YANDEX_MAPS_API_KEY) приоритет — живой геокодер; встроенные
 * координаты — страховка, чтобы пины известных адресов не пропадали.
 */
const KNOWN_COORDS = [
  {
    match: /ленина,?\s*30/i,
    coords: [56.4653819, 84.9501609], // Главный корпус ТПУ (Спортклуб)
  },
  {
    match: /карпова,?\s*4/i,
    coords: [56.4614233, 84.9465302], // Спортивный комплекс ТПУ (ФОЦ)
  },
];

const knownCoords = (address) => {
  const hit = KNOWN_COORDS.find((k) => k.match.test(address ?? ""));
  return hit ? hit.coords : null;
};

const geoCache = new Map();

const geocodeAddress = async (ym, address) => {
  if (geoCache.has(address)) return geoCache.get(address);
  let coords = null;
  try {
    const res = await ym.geocode(address, { results: 1 });
    const first = res.geoObjects.get(0);
    if (first) coords = first.geometry.getCoordinates();
  } catch {
    /* геокодер недоступен (401 без ключа) — страховка ниже */
  }
  if (!coords) coords = knownCoords(address);
  geoCache.set(address, coords);
  return coords;
};

/** Томск — центр карты, пока метки не расставлены. */
const TOMSK_CENTER = async (ym) => {
  try {
    const coords = await geocodeAddress(ym, "г. Томск");
    if (coords) return coords;
  } catch {
    /* центр не критичен */
  }
  return [56.4653819, 84.9501609]; // Главный корпус ТПУ
};

/* ── SVG-пин (data-URI, никаких внешних ассетов) ─────────────────────── */

/**
 * Пин-капля с номером. Состояния: default (brand #003466), hot (строка
 * в списке под мышью — #002a52), selected (#00162e + белое кольцо 3px +
 * мягкая тень-подложка). Геометрия у состояний одна — не скачет hit-area.
 */
const pinSvg = (num, state) => {
  const fill =
    state === "selected"
      ? "#00162e"
      : state === "hot"
        ? "#002a52"
        : "#003466";
  const strokeW = state === "selected" ? 3 : 2;
  const shadow =
    state === "selected"
      ? '<ellipse cx="23" cy="54" rx="9" ry="2.5" fill="rgb(0 16 34 / .22)"/>'
      : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="58" viewBox="0 0 46 58">` +
    `${shadow}` +
    `<path d="M23 4c-8.8 0-16 7.2-16 16 0 12 16 34 16 34s16-22 16-34c0-8.8-7.2-16-16-16z" fill="${fill}" stroke="#ffffff" stroke-width="${strokeW}"/>` +
    `<text x="23" y="21" text-anchor="middle" dominant-baseline="middle" font-family="Kontora, Arial, sans-serif" font-size="14" font-weight="700" fill="#ffffff">${num}</text>` +
    `</svg>`
  );
};

const pinHref = (num, state) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pinSvg(num, state))}`;

const PIN_SIZE = [46, 58];
const PIN_OFFSET = [-23, -58]; // якорь — кончик капли

/* ── Компонент ─────────────────────────────────────────────────────────── */

const PickupMap = ({ points = [], selectedId = null, onSelect, hotId = null }) => {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const marksRef = useRef(new Map()); // point.id → { placemark, num }
  const lastSelectedRef = useRef(null);

  /* Пропсы читаются через рефы: карта строится один раз, а выбор/ховер
     обновляют пины отдельными эффектами — без пересоздания карты. */
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [reason, setReason] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [resolved, setResolved] = useState(0); // сколько адресов геокодировано

  /* ── Инициализация карты + расстановка пинов по адресам ───────────── */
  useEffect(() => {
    let disposed = false;
    setStatus("loading");
    setReason(null);
    setResolved(0);

    loadYmaps()
      .then(async (ym) => {
        if (disposed || !boxRef.current) return;

        const map = new ym.Map(
          boxRef.current,
          { center: await TOMSK_CENTER(ym), zoom: 12, controls: ["zoomControl"] },
          { minZoom: 9, maxZoom: 18 },
        );
        /* Прокрутка страницы не должна застревать в карте: колесо
           зума выключаем — двигают карту драгом/кнопками зума. */
        map.behaviors.disable("scrollZoom");
        mapRef.current = map;
        marksRef.current = new Map();

        let ok = 0;
        const coordsList = [];
        const list = pointsRef.current;
        for (let i = 0; i < list.length; i += 1) {
          const point = list[i];
          if (disposed) return;
          try {
            const coords = await geocodeAddress(ym, point.address);
            if (!coords) continue;
            ok += 1;
            coordsList.push(coords);

            const placemark = new ym.Placemark(
              coords,
              {
                iconContent: String(i + 1),
                balloonContentHeader: `<strong>${point.name}</strong>`,
                balloonContentBody: [
                  point.address,
                  point.hours,
                  point.contact,
                ]
                  .filter(Boolean)
                  .join("<br/>"),
                balloonContentFooter:
                  point.id === selectedIdRef.current
                    ? "Точка выбрана"
                    : "Нажмите, чтобы выбрать эту точку",
              },
              {
                iconLayout: "default#image",
                iconImageHref: pinHref(
                  i + 1,
                  point.id === selectedIdRef.current ? "selected" : "default",
                ),
                iconImageSize: PIN_SIZE,
                iconImageOffset: PIN_OFFSET,
              },
            );

            placemark.events.add("click", () => {
              onSelectRef.current?.(point.id);
              /* балун открывает сам клик по метке; повторный клик по
                 выбранной — центрирует на ней */
              map.setCenter(coords, 16, { checkZoomRange: true });
            });

            map.geoObjects.add(placemark);
            marksRef.current.set(point.id, { placemark, num: i + 1 });
          } catch {
            /* адрес не геокодировался — пин пропускаем, строка в
               списке остаётся рабочей */
          }
        }

        if (disposed) {
          map.destroy();
          return;
        }

        setResolved(ok);

        if (coordsList.length > 1) {
          /* setBounds ждёт рамку [[юг,запад],[север,восток]]. Сырой список
             координат с обратным порядком (север встретился раньше юга)
             читается API как прямоугольник «через весь мир» — карта
             улетает на ~180° и в minZoom, пины оказываются зажаты в
             ±32767px за краями (замечено на Ленина 30 → Карпова 4).
             Нормализуем рамку min/max по каждой оси — порядок точек
             перестаёт иметь значение. */
          const lats = coordsList.map((c) => c[0]);
          const lons = coordsList.map((c) => c[1]);
          map.setBounds(
            [
              [Math.min(...lats), Math.min(...lons)],
              [Math.max(...lats), Math.max(...lons)],
            ],
            {
              checkZoomRange: true,
              zoomMargin: [48, 24, 24, 24],
            },
          );
        } else if (coordsList.length === 1) {
          map.setCenter(coordsList[0], 15, { checkZoomRange: true });
        }

        lastSelectedRef.current = selectedIdRef.current;
        setStatus("ready");
      })
      .catch((err) => {
        if (disposed) return;
        setReason(
          err?.message === "network"
            ? "Не удалось загрузить карты Яндекса — проверьте подключение к сети."
            : "Карта временно недоступна — попробуйте ещё раз.",
        );
        setStatus("error");
      });

    return () => {
      disposed = true;
      try {
        mapRef.current?.destroy();
      } catch {
        /* карта уже уничтожена */
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  /* ── Смена выбранной точки: пин становится «selected», центр едет ─── */
  useEffect(() => {
    if (status !== "ready" || selectedId === lastSelectedRef.current) return;
    lastSelectedRef.current = selectedId;
    marksRef.current.forEach(({ placemark }, id) => {
      placemark.options.set(
        "iconImageHref",
        pinHref(
          marksRef.current.get(id).num,
          id === selectedId ? "selected" : "default",
        ),
      );
    });
    const target = marksRef.current.get(selectedId);
    if (target && mapRef.current) {
      mapRef.current.setCenter(
        target.placemark.geometry.getCoordinates(),
        16,
        { checkZoomRange: true },
      );
    }
  }, [selectedId, status]);

  /* ── Hot-пин при hover/фокусе строки списка ──────────────────────── */
  useEffect(() => {
    if (status !== "ready") return;
    marksRef.current.forEach(({ placemark }, id) => {
      const state =
        id === selectedId
          ? "selected"
          : id === hotId
            ? "hot"
            : "default";
      placemark.options.set(
        "iconImageHref",
        pinHref(marksRef.current.get(id).num, state),
      );
    });
  }, [hotId, selectedId, status]);

  return (
    <div className={styles.wrap}>
      <p className={styles.srOnly}>
        Карта точек выдачи на «Яндекс.Карте» — иллюстрация к списку ниже.
        Выбрать точку можно кнопкой в списке.
      </p>
      {status === "error" && (
        <div className={styles.fail} role="status">
          <p className={styles.failText}>{reason}</p>
          <button
            type="button"
            className={styles.failBtn}
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Повторить
          </button>
        </div>
      )}
      <div
        ref={boxRef}
        className={styles.box}
        aria-hidden="true"
        data-loading={status === "loading" ? "1" : "0"}
      />
      {status === "ready" && resolved === 0 && (
        <p className={styles.warn} role="status">
          Адреса не удалось показать на карте — выберите точку из списка.
        </p>
      )}
      {status === "ready" && resolved > 0 && resolved < points.length && (
        <p className={styles.warn}>
          На карте показаны {resolved} из {points.length} точек — остальные
          выбирайте по списку.
        </p>
      )}
      {status === "loading" && (
        <p className={styles.loading} role="status">
          Загружаем карту точек выдачи…
        </p>
      )}
    </div>
  );
};

export default PickupMap;
