/**
 * OrdersRepositoryPort — порт репозитория заказов (B-025).
 */

export interface OrderItemRow {
  id: number;
  productId: number | null;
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
  createdAt: Date;
  items: OrderItemRow[];
}

export interface CreateOrderInput {
  userId: string;
  totalPoints: number;
  status: string;
  items: Array<{
    productId: number | null;
    name: string;
    image: string;
    points: number;
    quantity: number;
    linePoints: number;
  }>;
}

export interface OrdersRepositoryPort {
  findById(id: number): Promise<OrderRow | null>;
  findByUserId(userId: string): Promise<OrderRow[]>;
  createOrder(input: CreateOrderInput): Promise<OrderRow>;
  updateStatus(orderId: number, toStatus: string): Promise<void>;
  /** B-020: заказы в picked_up старше cutoff — для авто-завершения через 24ч. */
  findStalePickedUp(olderThan: Date): Promise<OrderRow[]>;
}
