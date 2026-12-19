/**
 * OrdersRepositoryPort — порт репозитория заказов (B-025).
 *
 * ПОСЛЕ ЭТАПА 5 (миграция 20261212110500, решение К4):
 *   • строка корзины = пара (товар, ВАРИАНТ): OrderItemRow несёт variantId
 *     и снапшот sizeLabel (D16);
 *   • заказ создаётся с точкой выдачи и снапшотом адреса (D17),
 *     сквозным номером TPU-<год>-<№№№№> (§3.6) и первой строкой
 *     таймлайна OrderStatusHistory (NULL → pending) в той же записи;
 *   • каждый перевод статуса пишет строку таймлайна (from/to, кем, когда,
 *     причина) — единственный источник дат фактов (§3.6);
 *   • отмена пользователем — только из pending (D8), причина обязательна;
 *     возврат (D20) — отдельный терминал refunded.
 */

export interface OrderItemRow {
  id: number;
  productId: number | null;
  /** Э3 (D16): вариант, с которого списан остаток. */
  variantId: number | null;
  /** Э3 (D16): снапшот подписи размера на момент оформления. */
  sizeLabel: string;
  name: string;
  image: string;
  points: number;
  quantity: number;
  linePoints: number;
}

export interface OrderRow {
  id: number;
  userId: string;
  totalPoints: number;
  status: string;
  /** Человекочитаемое название статуса из справочника (аудит С7) —
   *  чтобы фронт не тащил свой словарь статусов. */
  statusName: string;
  /** Вопрос 2 аудита: код получения (не NULL только после перевода в ready). */
  pickupCode: string | null;
  /** Э5 (§3.6): сквозной номер заказа. */
  number: string | null;
  /** Э5 (D17): точка выдачи — снапшот выбран при оформлении. */
  pickupPointId: number | null;
  pickupAddress: string | null;
  /** Э5 (D8): причина отмены. */
  cancelReason: string | null;
  createdAt: Date;
  items: OrderItemRow[];
}

export interface CreateOrderInput {
  userId: string;
  totalPoints: number;
  status: string;
  /** D17: обязательная активная точка выдачи. */
  pickupPointId: number;
  /** Аудит корзины §6: ключ идемпотентности checkout от клиента.
   *  Повтор запроса с тем же ключом не создаёт второй заказ. */
  idempotencyKey?: string | null;
  items: Array<{
    productId: number | null;
    variantId: number | null;
    name: string;
    image: string;
    points: number;
    quantity: number;
    linePoints: number;
    sizeLabel: string;
  }>;
}

export interface StatusChangeMeta {
  /** Кто переводит (UUID) — null = система/планировщик. */
  changedById?: string | null;
  /** Причина (обязательна для cancelled — инвариант кода). */
  reason?: string | null;
  /** Вопрос 2 аудита: код получения — пишется в заказ при переводе в ready. */
  pickupCode?: string | null;
}

export interface OrderTimelineRow {
  id: number;
  orderId: number;
  fromStatus: string | null;
  toStatus: string;
  changedById: string | null;
  reason: string | null;
  createdAt: Date;
}

export interface OrdersRepositoryPort {
  findById(id: number): Promise<OrderRow | null>;
  findByUserId(userId: string): Promise<OrderRow[]>;
  /**
   * Э5: создание заказа — со сквозным номером, снапшотом точки выдачи
   * и ПЕРВОЙ строкой таймлайна (NULL → статус заказа). Номер генерирует
   * репозиторий (advisory-lock по году внутри транзакции UoW).
   */
  createOrder(input: CreateOrderInput): Promise<OrderRow>;

  /** Аудит корзины §6: заказ по ключу идемпотентности checkout. */
  findOrderByIdempotencyKey(key: string): Promise<OrderRow | null>;
  /**
   * Э5: перевод статуса + строка таймлайна + cancelReason при отмене
   * (+pickupCode при переводе в ready, вопрос 2 аудита).
   */
  updateStatus(
    orderId: number,
    toStatus: string,
    meta?: StatusChangeMeta,
  ): Promise<void>;
  /**
   * Э5 (§3.6): таймлайн заказа для карточки в ЛК — даты фактов только
   * отсюда (у легаси-заказов до Э5 пусто, фабрика дат не возвращается).
   */
  findTimeline(orderId: number): Promise<OrderTimelineRow[]>;
}
