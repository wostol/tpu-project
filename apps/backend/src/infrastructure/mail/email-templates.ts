/**
 * B-203 (Этап Р4): три шаблона писем (D22, план БД §3.7).
 *
 *   order-created   — «Заказ оформлен» (pending после checkout)
 *   order-ready     — «Готов к выдаче» (переход в ready)
 *   pickup-reminder — «Напоминание о выдаче» (кнопка админа, D19)
 *
 * В напоминании обязателен состав (D22): номер, позиции с РАЗМЕРАМИ,
 * точка выдачи, адрес, часы, контакт. Письма транзакционные (о собственном
 * заказе) — согласие на рассылку не требуется; в футере — ссылка на
 * политику обработки ПДн (152-ФЗ, D10).
 *
 * Шаблоны — чистые функции (без инфраструктуры): тестируются в изоляции,
 * рендерятся MailService-ом перед отправкой.
 */

/** Данные заказа для письма (грузит MailService по orderId). */
export interface OrderEmailData {
  /** Имя получателя (firstName + lastName, фолбэк — username). */
  userName: string;
  orderNumber: string;
  totalPoints: number;
  /** Позиции с РАЗМЕРАМИ (снапшот sizeLabel — D16). */
  items: Array<{
    name: string;
    sizeLabel: string | null;
    quantity: number;
    points: number;
  }>;
  pickupPoint: {
    name: string;
    address: string;
    hours: string;
    contact: string | null;
    responsible: string | null;
  } | null;
  /**
   * Вопрос 2 аудита: код получения. Пишется при переводе в ready; студент
   * называет его при выдаче, админ сверяет (POST /orders/:id/complete).
   * NULL у легаси-заказов и писем, не связанных с выдачей.
   */
  pickupCode?: string | null;
}

export type OrderEmailTemplateId =
  | "order-created"
  | "order-ready"
  | "pickup-reminder";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const BRAND = "Спортклуб ТПУ";

/** Футер: транзакционный характер письма + политика ПДн (D10/D22). */
function footer(): string {
  return (
    "Это транзакционное письмо о вашем заказе в программе лояльности спортклуба ТПУ. " +
    "Письмо отправлено автоматически, отвечать на него не нужно. " +
    'Политика обработки персональных данных: <a href="https://sportclub.tpu.ru/privacy">sportclub.tpu.ru/privacy</a>'
  );
}

function itemsList(data: OrderEmailData): string {
  return data.items
    .map(
      (i) =>
        `• ${i.name}${i.sizeLabel ? ` (размер ${i.sizeLabel})` : ""} × ${i.quantity} — ${i.points} б.`,
    )
    .join("\n");
}

function pickupBlock(data: OrderEmailData): string {
  if (!data.pickupPoint)
    return "Точка выдачи уточняется — мы напишем дополнительно.";
  const p = data.pickupPoint;
  const lines = [
    `<strong>${p.name}</strong>`,
    p.address,
    `Часы работы: ${p.hours}`,
  ];
  if (p.responsible) lines.push(`Ответственный: ${p.responsible}`);
  if (p.contact) lines.push(`Контакт: ${p.contact}`);
  return lines.join("<br>");
}

/** Блок кода получения (вопрос 2 аудита) — в шаблоны готовности/напоминания. */
function pickupCodeBlock(data: OrderEmailData): string {
  return data.pickupCode
    ? `<p><strong>Код получения: ${data.pickupCode}</strong> — назовите его при выдаче в точке.</p>`
    : "";
}

/** «Заказ оформлен» — подтверждение checkout (pending). */
export function renderOrderCreated(data: OrderEmailData): RenderedEmail {
  const subject = `Заказ ${data.orderNumber} оформлен — ${BRAND}`;
  const html = `
<p>${data.userName}, спасибо за заказ!</p>
<p>Заказ <strong>${data.orderNumber}</strong> оформлен и оплачен ${data.totalPoints} баллами.</p>
<p><strong>Состав заказа:</strong><br>${data.items
    .map(
      (i) =>
        `• ${i.name}${i.sizeLabel ? ` (размер ${i.sizeLabel})` : ""} × ${i.quantity} — ${i.points} б.`,
    )
    .join("<br>")}</p>
<p><strong>Где получить:</strong><br>${pickupBlock(data)}</p>
<p>Как только заказ будет готов, мы пришлём отдельное письмо.</p>
<p style="color:#666;font-size:12px;margin-top:24px">${footer()}</p>`.trim();
  const text = `${data.userName}, спасибо за заказ!

Заказ ${data.orderNumber} оформлен и оплачен ${data.totalPoints} баллами.

Состав заказа:
${itemsList(data)}

Где получить:
${pickupBlock(data)
  .replace(/<br>/g, "\n")
  .replace(/<[^>]+>/g, "")}

Как только заказ будет готов, мы пришлём отдельное письмо.

${footer().replace(/<[^>]+>/g, "")}`.trim();
  return { subject, html, text };
}

/** «Готов к выдаче» — переход в ready. */
export function renderOrderReady(data: OrderEmailData): RenderedEmail {
  const subject = `Заказ ${data.orderNumber} готов к выдаче — ${BRAND}`;
  const html = `
<p>${data.userName}, ваш заказ готов!</p>
<p>Заказ <strong>${data.orderNumber}</strong> ожидает вас в точке выдачи.</p>
<p><strong>Состав заказа:</strong><br>${data.items
    .map(
      (i) =>
        `• ${i.name}${i.sizeLabel ? ` (размер ${i.sizeLabel})` : ""} × ${i.quantity} — ${i.points} б.`,
    )
    .join("<br>")}</p>
<p><strong>Точка выдачи:</strong><br>${pickupBlock(data)}</p>
${pickupCodeBlock(data)}<p>При себе иметь студенческий билет.</p>
<p style="color:#666;font-size:12px;margin-top:24px">${footer()}</p>`.trim();
  const text = `${data.userName}, ваш заказ готов!

Заказ ${data.orderNumber} ожидает вас в точке выдачи.

Состав заказа:
${itemsList(data)}

Точка выдачи:
${pickupBlock(data)
  .replace(/<br>/g, "\n")
  .replace(/<[^>]+>/g, "")}

${data.pickupCode ? `Код получения: ${data.pickupCode} — назовите его при выдаче.` : ""}

При себе иметь студенческий билет.

${footer().replace(/<[^>]+>/g, "")}`.trim();
  return { subject, html, text };
}

/** «Напоминание о выдаче» — кнопка админа (D19: никаких cron-автоотмен). */
export function renderPickupReminder(data: OrderEmailData): RenderedEmail {
  const subject = `Напоминание: заказ ${data.orderNumber} ждёт вас — ${BRAND}`;
  const html = `
<p>${data.userName}, напоминаем: ваш заказ ещё не получен.</p>
<p>Заказ <strong>${data.orderNumber}</strong> готов и ждёт вас в точке выдачи.</p>
<p><strong>Состав заказа:</strong><br>${data.items
    .map(
      (i) =>
        `• ${i.name}${i.sizeLabel ? ` (размер ${i.sizeLabel})` : ""} × ${i.quantity} — ${i.points} б.`,
    )
    .join("<br>")}</p>
<p><strong>Точка выдачи:</strong><br>${pickupBlock(data)}</p>
${pickupCodeBlock(data)}<p>Если заказ больше не нужен — напишите нам, мы оформим возврат баллов.</p>
<p style="color:#666;font-size:12px;margin-top:24px">${footer()}</p>`.trim();
  const text = `${data.userName}, напоминаем: ваш заказ ещё не получен.

Заказ ${data.orderNumber} готов и ждёт вас в точке выдачи.

Состав заказа:
${itemsList(data)}

Точка выдачи:
${pickupBlock(data)
  .replace(/<br>/g, "\n")
  .replace(/<[^>]+>/g, "")}

${data.pickupCode ? `Код получения: ${data.pickupCode} — назовите его при выдаче.` : ""}

Если заказ больше не нужен — напишите нам, мы оформим возврат баллов.

${footer().replace(/<[^>]+>/g, "")}`.trim();
  return { subject, html, text };
}

/** Диспетчер по идентификатору шаблона (использует NotificationsProcessor). */
export function renderOrderEmail(
  template: OrderEmailTemplateId,
  data: OrderEmailData,
): RenderedEmail {
  switch (template) {
    case "order-created":
      return renderOrderCreated(data);
    case "order-ready":
      return renderOrderReady(data);
    case "pickup-reminder":
      return renderPickupReminder(data);
  }
}
