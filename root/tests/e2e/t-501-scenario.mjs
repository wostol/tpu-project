#!/usr/bin/env node
/**
 * T-501 (Этап Р5): сквозной сценарий на свежей базе (prisma reset + seed).
 *
 * Цепочка (ТЗ Р5, задача T-501):
 *   1.  вход (пользователь + админ);
 *   2.  запись на мероприятие (будущее, без активной записи);
 *   3.  начисление баллов — админ отмечает присутствие (B-018);
 *   4.  заказ С РАЗМЕРОМ и точкой выдачи (checkout, D16/D17);
 *   5.  отмена заказа с причиной (D8);
 *   6.  возврат баллов (PointsHistory refund);
 *   7.  повторная запись после отмены (D6): регистрация → отмена записи →
 *       повторная регистрация;
 *   8.  новый заказ (остаётся в pending).
 *
 * Запуск (бэкенд должен быть поднят на свежей базе):
 *   cd root/tests/e2e
 *   BASE_URL=http://localhost:3000 \
 *   TEST_USER=captain@tpu.ru TEST_PASS=captain123 \
 *   node t-501-scenario.mjs
 *
 * По умолчанию TEST_USER=captain@tpu.ru — у сида хватит баллов на товар
 * с размером (футболка S, 1100 б.); user@tpu.ru (680 б.) возьмёт товар
 * без размера, если баллов не хватит.
 *
 * Выход: код 0 — все шаги прошли; 1 — есть провалы (список в конце).
 */
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const TEST_USER = process.env.TEST_USER || "captain@tpu.ru";
const TEST_PASS = process.env.TEST_PASS || "captain123";
const ADMIN_USER = process.env.ADMIN_USER || "admin@tpu.ru";
const ADMIN_PASS = process.env.ADMIN_PASS || "admin123";

// ─── Мини-HTTP-клиент с cookie-jar (JWT в httpOnly cookies) ────────────────
class Client {
  constructor(name) {
    this.name = name;
    this.cookies = new Map();
  }

  async request(method, path, body) {
    const headers = {};
    if (this.cookies.size) {
      headers.cookie = [...this.cookies.entries()]
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    }
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    for (const setCookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = setCookie.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      /* пустое тело */
    }
    return { status: res.status, ok: res.ok, body: json };
  }

  get(path) {
    return this.request("GET", path);
  }
  post(path, body) {
    return this.request("POST", path, body ?? {});
  }
  put(path, body) {
    return this.request("PUT", path, body);
  }
  del(path, body) {
    return this.request("DELETE", path, body);
  }
}

// ─── Регистрация шагов и ассерты ───────────────────────────────────────────
const results = [];
let stepNo = 0;
function step(name) {
  stepNo += 1;
  console.log(`\n[${String(stepNo).padStart(2, "0")}] ${name}`);
  return {
    check(label, condition, detail) {
      const ok = Boolean(condition);
      results.push({ step: stepNo, name, label, ok });
      console.log(
        `     ${ok ? "OK " : "FAIL"}  ${label}${ok ? "" : `  →  ${detail ?? ""}`}`,
      );
      return ok;
    },
  };
}
function summary() {
  const failed = results.filter((r) => !r.ok);
  console.log("\n──────────────────────────────────────────────────────");
  console.log(
    `ИТОГ T-501: ${results.length - failed.length}/${results.length} проверок прошло, провалов: ${failed.length}`,
  );
  for (const f of failed) {
    console.log(`  ✗ шаг ${f.step} (${f.name}): ${f.label}`);
  }
  process.exit(failed.length ? 1 : 0);
}

// ─── Сценарий ──────────────────────────────────────────────────────────────
async function main() {
  const user = new Client("user");
  const admin = new Client("admin");

  // 1. Вход ----------------------------------------------------------------
  const s1 = step("Вход (test-login) и профиль");
  const login = await user.post("/api/auth/test-login", {
    email: TEST_USER,
    password: TEST_PASS,
  });
  s1.check("вход пользователя 200", login.status === 200, JSON.stringify(login.body));
  s1.check("роль USER в ответе", login.body?.user?.role === "USER", JSON.stringify(login.body?.user));
  const adminLogin = await admin.post("/api/auth/test-login", {
    email: ADMIN_USER,
    password: ADMIN_PASS,
  });
  s1.check("вход админа 200, роль ADMIN", adminLogin.body?.user?.role === "ADMIN", JSON.stringify(adminLogin.body?.user));

  const me0 = await user.get("/api/profile/me");
  const balance0 = me0.body?.totalPoints;
  s1.check("профиль отдаёт баланс", typeof balance0 === "number", JSON.stringify(me0.body));

  // 2. Запись на мероприятие ----------------------------------------------
  const s2 = step("Запись на мероприятие (будущее, не занятое пользователем)");
  const events = await user.get("/api/events");
  s2.check("GET /api/events 200", events.status === 200);
  const now = Date.now();
  const future = (events.body ?? []).filter(
    (e) =>
      e.status === "published" &&
      new Date(e.startDate).getTime() > now + 3 * 3600 * 1000 && // +окно отмены 2ч
      !e.isRegistered &&
      !e.myTeam,
  );
  s2.check("найдено свободное будущее мероприятие", future.length > 0, "сид не содержит подходящих событий");
  if (future.length < 2) {
    console.log("     ВНИМАНИЕ: нужно ≥2 свободных события (шаги 2 и 7), найдено:", future.length);
  }
  const eventA = future[0];
  const eventB = future[1] ?? future[0];
  s2.check(`событие A #${eventA?.id} «${eventA?.title?.slice(0, 40)}»`, Boolean(eventA));

  const reg = await user.post(`/api/events/${eventA.id}/register`, {
    registrationType: "participant",
  });
  s2.check("POST /register 201/200", reg.status === 200 || reg.status === 201, JSON.stringify(reg.body));

  // Повторная запись отклоняется (быстрый отказ в коде, К1 в базе)
  const regDup = await user.post(`/api/events/${eventA.id}/register`, {
    registrationType: "participant",
  });
  s2.check("повторная запись отклоняется (409)", regDup.status === 409, `status=${regDup.status}`);

  // 3. Начисление баллов (отметка админом) ----------------------------------
  const s3 = step("Начисление баллов: админ отмечает присутствие (B-018)");
  const userId = login.body.user.id;
  const attendance = await admin.post(`/api/events/${eventA.id}/attendance`, {
    attendances: [{ userId, isPresent: true, result: "participation" }],
  });
  s3.check("POST /attendance 200", attendance.status === 200, JSON.stringify(attendance.body));
  const award = (attendance.body?.awards ?? []).find((a) => a.userId === userId);
  s3.check("баллы начислены (awards[0].points > 0)", award?.points > 0, JSON.stringify(attendance.body));

  const me1 = await user.get("/api/profile/me");
  const balance1 = me1.body?.totalPoints;
  s3.check(
    `баланс вырос: ${balance0} → ${balance1}`,
    balance1 === balance0 + award.points,
    `awards=${JSON.stringify(award)}`,
  );

  // 4. Заказ с размером и точкой выдачи --------------------------------------
  const s4 = step("Заказ с размером и точкой выдачи (D16/D17)");
  const points1 = await user.get("/api/profile/points");
  s4.check("GET /api/profile/points 200 (история для сверки)", points1.status === 200);

  const shop = await user.get("/api/shop");
  s4.check("GET /api/shop 200", shop.status === 200);
  const variants = [];
  for (const item of shop.body ?? []) {
    for (const v of item.variants ?? []) {
      if (v.stock > 0 && v.isActive !== false) {
        variants.push({
          variantId: v.id,
          points: item.points,
          size: v.sizeName,
          hasSize: v.sizeCode !== "none" && v.sizeCode != null,
          name: item.name,
        });
      }
    }
  }
  // Приоритет: вариант С размером по балансу; иначе любой по балансу.
  const affordable = variants.filter((v) => v.points <= balance1);
  const sized = affordable.filter((v) => v.hasSize);
  const chosen = sized[0] ?? affordable[0];
  s4.check(
    chosen
      ? `выбран товар: ${chosen.name} (${chosen.size}) — ${chosen.points} б.`
      : "нет доступного по балансу товара",
    Boolean(chosen),
    `balance=${balance1}`,
  );
  s4.check("в заказе есть РАЗМЕР (D16)", chosen?.hasSize === true, "все товары с размером дороже баланса — запустите с TEST_USER=captain@tpu.ru");

  const pickupPoints = await user.get("/api/shop/pickup-points");
  const point = (pickupPoints.body ?? [])[0];
  s4.check("точка выдачи получена (D17)", Boolean(point), JSON.stringify(pickupPoints.body));

  const order = await user.post("/api/shop/checkout", {
    items: [{ variantId: chosen.variantId, quantity: 1 }],
    pickupPointId: point.id,
    idempotencyKey: crypto.randomUUID(),
  });
  s4.check("POST /checkout 201", order.status === 201, JSON.stringify(order.body));
  s4.check(
    "заказ в pending со сквозным номером",
    order.body?.status === "pending" && /^TPU-\d{4}-\d+$/.test(order.body?.number ?? ""),
    JSON.stringify(order.body?.status ?? order.body),
  );
  const orderId = order.body?.id;
  const orderPoints = order.body?.totalPoints ?? chosen.points;

  const me2 = await user.get("/api/profile/me");
  s4.check(
    `баллы списаны: ${balance1} → ${me2.body?.totalPoints}`,
    me2.body?.totalPoints === balance1 - orderPoints,
    JSON.stringify(me2.body?.totalPoints),
  );

  // 5. Отмена заказа с причиной ----------------------------------------------
  const s5 = step("Отмена заказа с причиной (D8, владелец из pending)");
  const cancel = await user.post(`/api/orders/${orderId}/transition`, {
    status: "cancelled",
    reason: "Передумал — заберу мерч в следующем месяце (T-501)",
  });
  s5.check(
    "POST /transition cancelled 200/201",
    cancel.status === 200 || cancel.status === 201,
    JSON.stringify(cancel.body),
  );

  // 6. Возврат баллов ---------------------------------------------------------
  const s6 = step("Возврат баллов (PointsHistory refund)");
  const me3 = await user.get("/api/profile/me");
  s6.check(
    `баланс восстановлен: ${me2.body?.totalPoints} → ${me3.body?.totalPoints}`,
    me3.body?.totalPoints === balance1,
    JSON.stringify(me3.body?.totalPoints),
  );
  const myOrders1 = await user.get("/api/orders");
  const cancelled = (myOrders1.body ?? []).find((o) => o.id === orderId);
  s6.check("заказ в статусе cancelled", cancelled?.status === "cancelled", JSON.stringify(cancelled));

  // 7. Повторная запись после отмены (D6) -------------------------------------
  const s7 = step("Повторная запись после отмены (D6, мероприятие B)");
  const regB = await user.post(`/api/events/${eventB.id}/register`, {
    registrationType: "participant",
  });
  s7.check("первая запись на B прошла", regB.status === 200 || regB.status === 201, JSON.stringify(regB.body));
  const unregB = await user.del(`/api/events/${eventB.id}/unregister`);
  s7.check(
    "отмена записи (DELETE /unregister) прошла",
    unregB.status === 200 || unregB.status === 201,
    JSON.stringify(unregB.body),
  );
  const regB2 = await user.post(`/api/events/${eventB.id}/register`, {
    registrationType: "participant",
  });
  s7.check(
    "ПОВТОРНАЯ запись после отмены прошла (D6)",
    regB2.status === 200 || regB2.status === 201,
    JSON.stringify(regB2.body),
  );

  // 8. Новый заказ -------------------------------------------------------------
  const s8 = step("Новый заказ (после отмены первого)");
  const order2 = await user.post("/api/shop/checkout", {
    items: [{ variantId: chosen.variantId, quantity: 1 }],
    pickupPointId: point.id,
    idempotencyKey: crypto.randomUUID(),
  });
  s8.check("второй checkout 201", order2.status === 201, JSON.stringify(order2.body));
  s8.check("новый заказ в pending", order2.body?.status === "pending", JSON.stringify(order2.body?.status));
  const me4 = await user.get("/api/profile/me");
  s8.check(
    `баллы снова списаны: ${me3.body?.totalPoints} → ${me4.body?.totalPoints}`,
    me4.body?.totalPoints === me3.body?.totalPoints - (order2.body?.totalPoints ?? orderPoints),
    JSON.stringify(me4.body?.totalPoints),
  );
  const myOrders2 = await user.get("/api/orders");
  s8.check(
    "в истории два заказа (cancelled + pending)",
    (myOrders2.body ?? []).filter((o) => o.id === orderId || o.id === order2.body?.id).length === 2,
    JSON.stringify((myOrders2.body ?? []).map((o) => ({ id: o.id, status: o.status }))),
  );

  summary();
}

main().catch((err) => {
  console.error("СЦЕНАРИЙ УПАЛ С ИСКЛЮЧЕНИЕМ:", err);
  process.exit(1);
});
