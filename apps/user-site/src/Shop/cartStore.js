import { create } from "zustand";
import { persist } from "zustand/middleware";

export const CART_STORAGE_KEY = "sportclub-cart";
export const CART_CHANGE_EVENT = "cart:change";

/**
 * Корзина ПОСЛЕ Э3/Р1 (D16): строка = ВАРИАНТ товара (размер × цвет),
 * а не товар. Остатки живут на вариантах — бэкенд принимает на checkout
 * пары (variantId, quantity). После смены варианта (пользователь выбрал
 * другой размер/цвет в корзине) variantId меняется на месте.
 *
 * Старая корзина (v1, пары productId) мигрируется: строки без variantId
 * дожидаются загрузки каталога и мапятся на первый доступный вариант
 * (syncWithCatalog) — товары без вариантов получают «без размера».
 *
 * ЗАЩИТА ОТ ПЕРЕКУПА (ревью корзины): add() принимает остаток варианта
 * (maxStock) и НЕ ДАЁТ накопить в строке больше, чем есть в наличии —
 * повторные «В корзину» с карточки/модалки не соберут 100 кружек при 5
 * на складе. Вызов возвращает { clamped, quantity, limit } — фронт показывает
 * тост «в наличии только N». Финальный арбитраж — на checkout (сервер).
 */

// Строка корзины: { variantId, productId, quantity }.
// variantId может временно отсутствовать у унаследованных строк —
// syncWithCatalog(products) резолвит их по каталогу или удаляет.
const normalizeItem = (raw) => ({
  variantId: Number.isInteger(raw?.variantId) ? raw.variantId : null,
  productId: Number.isInteger(raw?.productId) ? raw.productId : null,
  quantity: Math.max(1, Number(raw?.quantity) || 1),
});

/** Лимит строки: maxStock (остаток варианта) с потолком 99 (санити).
 * Без остатка (undefined/0/нечисло) лимит не применяется. */
const stockLimit = (maxStock) =>
  Number.isFinite(maxStock) && maxStock > 0
    ? Math.min(Math.floor(maxStock), 99)
    : null;

export const useCartStore = create(
  persist(
    (set, get) => ({
      items: [], // [{ variantId, productId, quantity }]

      /**
       * Добавить вариант в корзину (сливает одинаковые variantId).
       * maxStock — остаток варианта (v.stock из каталога): сумма в строке
       * НЕ выходит за него. Возврат: { clamped, quantity, limit }.
       */
      add: (productId, variantId, quantity = 1, maxStock) => {
        const qty = Math.max(1, Number(quantity) || 1);
        const limit = stockLimit(maxStock);
        const state = get();
        // Легаси-строка без варианта: не мержим (нет остатка — нет клампа),
        // ждём syncWithCatalog.
        if (!Number.isInteger(variantId)) {
          const legacy = state.items.find(
            (i) => i.productId === productId && i.variantId == null,
          );
          if (legacy) {
            set({
              items: state.items.map((i) =>
                i === legacy ? { ...i, quantity: i.quantity + qty } : i,
              ),
            });
          } else {
            set({
              items: [
                ...state.items,
                { variantId: null, productId, quantity: qty },
              ],
            });
          }
          return { clamped: false, quantity: qty, limit: null };
        }
        const existing = state.items.find((i) => i.variantId === variantId);
        const current = existing ? existing.quantity : 0;
        // Перекуп невозможен: желаемое — только в пределах остатка. Уже
        // «переполненная» строка (стара, до syncWithCatalog) НЕ уменьшается
        // add'ом — её чинит syncWithCatalog/checkout, а не добавление.
        const allowed =
          limit != null
            ? Math.max(current, Math.min(current + qty, limit))
            : current + qty;
        const clamped = allowed < current + qty;
        const addQty = allowed - current;
        if (existing) {
          set({
            items: state.items.map((i) =>
              i.variantId === variantId
                ? { ...i, quantity: Math.min(i.quantity + addQty, 99) }
                : i,
            ),
          });
        } else {
          set({
            items: [...state.items, { variantId, productId, quantity: addQty }],
          });
        }
        return { clamped, quantity: allowed, limit };
      },

      /** Сменить вариант строки (выбор размера/цвета в корзине). */
      changeVariant: (oldVariantId, newVariantId, productId) =>
        set((state) => {
          const line = state.items.find((i) => i.variantId === oldVariantId);
          if (!line || newVariantId === oldVariantId) return state;
          const target = state.items.find((i) => i.variantId === newVariantId);
          if (target) {
            // Такой вариант уже в корзине — сливаем количества.
            return {
              items: state.items
                .filter((i) => i.variantId !== oldVariantId)
                .map((i) =>
                  i.variantId === newVariantId
                    ? { ...i, quantity: i.quantity + line.quantity }
                    : i,
                ),
            };
          }
          return {
            items: state.items.map((i) =>
              i.variantId === oldVariantId
                ? { ...i, variantId: newVariantId, productId }
                : i,
            ),
          };
        }),

      /** Установить количество строки; maxStock (остаток варианта) —
       * страховочный потолок поверх санити-99. */
      setQuantity: (variantId, quantity, maxStock) => {
        const limit = stockLimit(maxStock);
        let qty = Number(quantity);
        if (limit != null) qty = Math.min(qty, limit);
        return set((state) => ({
          items:
            qty <= 0
              ? state.items.filter((i) => i.variantId !== variantId)
              : state.items.map((i) =>
                  i.variantId === variantId
                    ? { ...i, quantity: Math.min(qty, 99) }
                    : i,
                ),
        }));
      },

      remove: (variantId) =>
        set((state) => ({
          items: state.items.filter((i) => i.variantId !== variantId),
        })),

      clear: () => set({ items: [] }),

      /**
       * Синхронизация с каталогом (после GET /shop):
       *   • легаси-строки без variantId → первый активный вариант с остатком;
       *   • строки с несуществующим/проданным вариантом (stock 0) удаляются;
       *   • количество зажимается в остаток варианта.
       * Возвращает число изменений (для тоста «корзина обновлена»).
       */
      syncWithCatalog: (products) => {
        if (!Array.isArray(products)) return 0;
        const byProductId = new Map(products.map((p) => [p.id, p]));
        const byVariantId = new Map();
        for (const p of products) {
          for (const v of p.variants ?? []) byVariantId.set(v.id, { p, v });
        }
        let changed = 0;
        set((state) => {
          const next = [];
          for (const raw of state.items) {
            const item = normalizeItem(raw);
            if (item.variantId != null) {
              const hit = byVariantId.get(item.variantId);
              if (!hit || hit.v.stock <= 0) {
                changed += 1; // вариант исчез из каталога
                continue;
              }
              const qty = Math.min(item.quantity, hit.v.stock);
              if (qty !== item.quantity) changed += 1;
              next.push({ ...item, productId: hit.p.id, quantity: qty });
              continue;
            }
            // Легаси-строка: ищем первый активный вариант с остатком.
            const product = byProductId.get(item.productId);
            const fallback =
              product &&
              (product.variants ?? []).find(
                (v) => v.stock > 0 && v.isActive !== false,
              );
            if (fallback) {
              changed += 1;
              const existing = next.find((i) => i.variantId === fallback.id);
              if (existing) {
                existing.quantity = Math.min(
                  existing.quantity + item.quantity,
                  fallback.stock,
                );
              } else {
                next.push({
                  variantId: fallback.id,
                  productId: product.id,
                  quantity: Math.min(item.quantity, fallback.stock),
                });
              }
            } else {
              changed += 1; // товара/варианта больше нет
            }
          }
          // Дедуп по variantId на всякий случай (после смен вариантов).
          const merged = new Map();
          for (const i of next) {
            const key = i.variantId ?? `p${i.productId}`;
            const cur = merged.get(key);
            if (cur) cur.quantity += i.quantity;
            else merged.set(key, { ...i });
          }
          return { items: [...merged.values()] };
        });
        return changed;
      },
    }),
    {
      name: CART_STORAGE_KEY,
      version: 2,
      // v1 (пары productId) → v2: сохраняем строки как есть (без variantId),
      // syncWithCatalog доводит их до вариантов после загрузки каталога.
      migrate: (persisted) => {
        const items = Array.isArray(persisted?.items) ? persisted.items : [];
        return { items: items.map(normalizeItem) };
      },
    },
  ),
);

export const cartTotalCount = (items) =>
  items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);

/** Мгновенно уведомляем Header об изменении корзины */
useCartStore.subscribe((state, prevState) => {
  if (state.items !== prevState.items) {
    window.dispatchEvent(new Event(CART_CHANGE_EVENT));
  }
});

/** Миграция старой корзины (ключ "cart") в zustand стор */
export const migrateLegacyCart = () => {
  try {
    const legacy = JSON.parse(localStorage.getItem("cart") || "[]");
    if (Array.isArray(legacy)) {
      legacy.forEach((item) => {
        const productId = Number(item.productId ?? item.id);
        if (Number.isInteger(productId) && productId > 0) {
          useCartStore
            .getState()
            .add(productId, null, Math.max(1, item.quantity || 1));
        }
      });
    }
  } catch {
    // битый JSON — игнорируем
  }
  localStorage.removeItem("cart");
};
