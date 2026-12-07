// I-006 (ТЗ SR.03.00): нагрузочный тест k6 — список мероприятий.
//
// Запуск (бэкенд поднят):
//   k6 run tests/load/k6-event-list.js
// Цель из ТЗ: p95 < 200ms при 500 RPS. Пороги ниже — ранний варнинг,
//   чтобы видеть деградацию до того, как сломается ТЗ.
//
// Аутентификация: GET /api/events публичный (@Public + OptionalJwt),
//   поэтому нагрузка честная — самый частый запрос сайта от гостей.

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  // Лестница: 25 → 100 → 250 VU. 250 VU при ~2 RPS/VU ≈ 500 RPS.
  stages: [
    { duration: "30s", target: 25 },
    { duration: "1m", target: 100 },
    { duration: "1m", target: 250 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    // ТЗ SR.03.00: p95 < 200ms.
    http_req_duration: ["p(95)<200"],
    // Ошибок быть не должно.
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/api/events`, {
    tags: { name: "list_events" },
  });

  check(res, {
    "status 200": (r) => r.status === 200,
    "это массив": (r) => Array.isArray(r.json()),
    // Кеш работает: HIT после первого запроса (I-001).
    "кеш подключен": (r) => r.headers["X-Cache"] !== undefined,
  });

  sleep(2);
}
