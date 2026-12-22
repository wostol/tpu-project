import { Injectable } from "@nestjs/common";
import type { OrderRow } from "../../application/ports/repositories/orders.repository.port";

/**
 * OrderMapper — единое место, где доменный OrderRow превращается в ответ API.
 *
 * B-020: статус — код строки ('pending' | 'preparing' | 'ready' |
 * 'completed' | 'cancelled', вопрос 5 аудита), пришёл из OrderStatus-
 * справочника через репозиторий. С7 (аудит): рядом с кодом отдаём
 * человекочитаемое statusName — фронт не тащит собственный словарь статусов.
 *
 * Э5: в ответе — сквозной номер заказа (number), точка выдачи (pickupAddress
 * — снапшот на момент оформления, D17), причина отмены (cancelReason, D8)
 * и подпись размера в позициях (sizeLabel, Э3).
 *
 * Вопрос 2 аудита: pickupCode показывается владельцу, пока заказ ждёт
 * в точке выдачи (ready) — если уведомление потерялось, код виден в карточке.
 *
 * Две формы:
 *  - toSummary — для списка заказов (компактная, без массива позиций);
 *  - toDetail  — для страницы заказа (с полным составом items).
 */
@Injectable()
export class OrderMapper {
  toSummary(order: OrderRow) {
    const first = order.items[0];

    return {
      id: order.id,
      number: order.number,
      status: order.status,
      statusName: order.statusName,
      date: this.fmtDate(order.createdAt),
      time: this.fmtTime(order.createdAt),
      totalPoints: order.totalPoints,
      itemsCount: order.items.length,
      coverImage: first?.image ?? null,
      coverName: first?.name ?? "Заказ",
      pickupAddress: order.pickupAddress,
      cancelReason: order.cancelReason,
      // Код получения — только пока заказ ждёт в точке (ready).
      pickupCode: order.status === "ready" ? order.pickupCode : null,
    };
  }

  toDetail(order: OrderRow) {
    return {
      ...this.toSummary(order),
      items: order.items.map((i) => ({
        id: i.id,
        name: i.name,
        image: i.image,
        points: i.points,
        quantity: i.quantity,
        linePoints: i.linePoints,
        sizeLabel: i.sizeLabel,
        variantId: i.variantId,
      })),
    };
  }

  private fmtDate(d: Date): string {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}.${mm}.${d.getFullYear()}`;
  }

  private fmtTime(d: Date): string {
    return `${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes(),
    ).padStart(2, "0")}`;
  }
}
