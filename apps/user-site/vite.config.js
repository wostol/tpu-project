import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import { Agent } from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/**
 * F-010 (фаза 5): CSP-мета-тег добавляется ТОЛЬКО в production-сборку.
 * Почему не руками в index.html: в dev Vite требует inline react-refresh
 * preamble и WebSocket для HMR — строгая CSP ломает разработку.
 * Плагин ниже через transformIndexHtml (enforce: 'post') вставляет
 * мета-тег в готовый index.html при `vite build`.
 *
 * Требования ТЗ: IS.01.03, IS.04.01.
 * - script-src — 'self' + домены API Яндекс.Карт (реальная карта точек
 *   выдачи на странице корзины: api-maps.yandex.ru — скрипт карты и её
 *   модули, yastatic.net — статика API);
 * - style-src 'unsafe-inline' — CSS-in-JS/инлайн-стили компонентов
 *   (и style-атрибуты меток карты);
 * - img-src 'self' data: https: — постеры/аватары с CDN + тайлы карты;
 * - connect-src — 'self' + геокодер Яндекс.Карт (адрес → координаты
 *   пина) api-maps.yandex.ru / geocode-maps.yandex.ru;
 * - font-src 'self' data: — локальные шрифты Kontora.
 *
 * Если фронт раздаётся через Nginx — продублируйте политику заголовком:
 *   add_header Content-Security-Policy "...";
 * (заголовок сильнее меты; тогда мету можно убрать).
 */
const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://api-maps.yandex.ru https://yastatic.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self' https://api-maps.yandex.ru https://geocode-maps.yandex.ru",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function cspMetaPlugin() {
  return {
    name: "csp-meta",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return html.replace(
          "</title>",
          `</title>\n    <meta http-equiv="Content-Security-Policy" content="${CSP_POLICY}" />`,
        );
      },
    },
  };
}

/**
 * Vite-плагин: отдаёт моковые данные для /api/* запросов.
 * Включается только когда VITE_USE_MOCKS=true.
 * Когда бэкенд оживёт — просто поставьте VITE_USE_MOCKS=false в .env.local,
 * и запросы пойдут через прокси на настоящий бэкенд. Код менять не нужно.
 */
function mockApiPlugin() {
  const mocksDir = path.resolve(__dirname, "src/mocks");

  /* Mock-SSE (как реальный GET /api/notifications/stream на Nest-бэке):
   * держим открытые соединения и умеем пушить в них уведомления —
   * mock-режим разработки остаётся полноценным: бейдж/тост приходят
   * без перезагрузки. События — ready / notification / ping (25с),
   * как в NotificationsService.streamFor. */
  const sseClients = new Set();
  const sseSend = (res, event, payload) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };
  const broadcastNotification = (payload) => {
    for (const res of sseClients) sseSend(res, "notification", payload);
  };

  return {
    name: "mock-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();

        const url = new URL(req.url, "http://localhost");
        const pathname = url.pathname;
        const segments = pathname.replace(/^\/api\//, "").split("/");
        const resource = segments[0];
        const id = segments[1];

        const readFile = (name) =>
          JSON.parse(fs.readFileSync(path.join(mocksDir, name), "utf-8"));
        const readFileSafe = (name) => {
          try {
            return readFile(name);
          } catch {
            return [];
          }
        };

        // SSE-стрим — отдельная ветка: без JSON-обработки, соединение
        // живёт до закрытия вкладки.
        if (pathname === "/api/notifications/stream") {
          res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          });
          sseClients.add(res);
          const all = readFileSafe("notifications.json");
          sseSend(res, "ready", {
            unread: all.filter((n) => !n.isRead).length,
          });
          const ping = setInterval(
            () => sseSend(res, "ping", Date.now()),
            25_000,
          );
          req.on("close", () => {
            clearInterval(ping);
            sseClients.delete(res);
          });
          return;
        }

        let data = null;
        let status = 200;

        try {
          if (resource === "events") {
            const events = readFile("events.json");
            if (segments[2] === "teams") {
              // Команды события (Р3): список публичный, POST — создание.
              const teams = readFile("teams.json").map((t) => ({
                ...t,
                eventId: parseInt(id, 10),
              }));
              if (req.method === "POST") {
                status = 201;
                data = { ...teams[0], name: "Новая команда (мок)" };
              } else {
                data = teams;
              }
            } else if (id === "my") {
              const user = readFile("user.json");
              // «Мои мероприятия»: в живом API каждая строка несёт
              // userRegistration (Г-1/Г-2 закрыты) + myTeam + season —
              // мок обогащается тем же контрактом, чтобы страница
              // отрабатывала все девять состояний §4.
              const REGS = {
                1: {
                  id: 11,
                  role: "participant",
                  status: "registered",
                  isCaptain: false,
                },
                2: {
                  id: 12,
                  role: "participant",
                  status: "attended",
                  isCaptain: true,
                  result: "winner",
                  pointsAwarded: 95,
                  isInUniversityTeam: true,
                },
                3: {
                  id: 13,
                  role: "fan",
                  status: "registered",
                  isCaptain: false,
                },
                4: {
                  id: 14,
                  role: "participant",
                  status: "attended",
                  isCaptain: false,
                  result: "prize",
                  pointsAwarded: 65,
                  hasNomination: true,
                },
                5: {
                  id: 15,
                  role: "participant",
                  status: "cancelled",
                  isCaptain: false,
                  cancelledAt: "2026-11-25T10:00:00.000Z",
                  cancelReason: "Травма",
                },
                6: {
                  id: 16,
                  role: "participant",
                  status: "attended",
                  isCaptain: false,
                  result: "participation",
                  pointsAwarded: 45,
                },
              };
              data = events
                .filter((e) => user.registeredEvents.includes(e.id))
                .map((e) => ({
                  ...e,
                  userRegistration: REGS[e.id] ?? null,
                  myTeam:
                    e.id === 1
                      ? {
                          id: 10,
                          name: "Топаз",
                          status: "approved",
                          isCaptain: false,
                        }
                      : null,
                  season: {
                    // Код семестра — как в shared/semester.ts: 'autumn_2026'.
                    code:
                      e.startDate >= "2026-09-01"
                        ? "autumn_2026"
                        : "spring_2026",
                    label:
                      e.startDate >= "2026-09-01"
                        ? "Осенний сезон 2026/27"
                        : "Весенний сезон 2026",
                  },
                }));
            } else if (
              id &&
              (segments[2] === "register" || segments[2] === "unregister")
            ) {
              data = { ok: true };
            } else if (id) {
              const numericId = parseInt(id, 10);
              data = events.find((e) => e.id === numericId);
              if (!data) status = 404;
            } else {
              data = events;
            }
          } else if (resource === "teams" && id) {
            // Мутации состава: join/approve/reject/leave — мок подтверждает.
            if (id === "my") {
              // «Мои команды» (ProfilePage): капитанские + членства.
              data = readFile("teams.json");
            } else if (req.method === "POST" && segments[2] === "members") {
              data = { ok: true };
            } else if (req.method === "POST") {
              const teams = readFile("teams.json");
              const team = teams.find((t) => t.id === parseInt(id, 10));
              data = {
                ...(team ?? teams[0]),
                myMembership: { status: "pending", isCaptain: false },
              };
            } else if (req.method === "DELETE") {
              data = { ok: true, deleted: true };
            } else if (req.method === "PATCH") {
              // PATCH /teams/:id (переименование/набор/капитанство) —
              // бэкендом ещё не поддерживается, мок отвечает честным 404.
              status = 404;
              data = { error: "Not implemented in mocks" };
            } else {
              data = readFile("teams.json").find(
                (t) => t.id === parseInt(id, 10),
              );
            }
          } else if (resource === "profile") {
            // Личный кабинет (аудит вкладки «Баллы»): /me, /points
            // (с пагинацией, как NestJS-контроллер), /orders, /orders/:id.
            if (segments[1] === "me") {
              data = readFile("profile-me.json");
            } else if (segments[1] === "pd-consent" && req.method === "PUT") {
              // Р3 (D10): мок фиксирует согласие фактом (версия+источник),
              // контракт повторяет ProfileService.acceptPdConsent.
              const now = new Date();
              data = {
                at: now.toISOString(),
                version: "1.0",
                source: "banner",
              };
            } else if (segments[1] === "points") {
              const page = Math.max(
                1,
                parseInt(url.searchParams.get("page") || "1", 10),
              );
              const limit = Math.min(
                50,
                Math.max(
                  1,
                  parseInt(url.searchParams.get("limit") || "10", 10),
                ),
              );
              // Как живой NestJS-репозиторий: свежие сверху.
              const all = readFile("points.json")
                .slice()
                .sort(
                  (a, b) =>
                    new Date(b.createdAt).getTime() -
                    new Date(a.createdAt).getTime(),
                );
              const start = (page - 1) * limit;
              data = {
                items: all.slice(start, start + limit),
                total: all.length,
                page,
                limit,
                totalPages: Math.ceil(all.length / limit),
              };
            } else if (segments[1] === "orders" && segments[2]) {
              // /profile/orders/:id — числовой id лежит в segments[2]
              const found = readFile("orders.json").find(
                (o) => Number(o.id) === parseInt(segments[2], 10),
              );
              if (!found) {
                status = 404;
                data = { message: "Заказ не найден" };
              } else {
                const { detail, ...summary } = found;
                data = { ...summary, ...detail };
              }
            } else if (segments[1] === "orders") {
              data = readFile("orders.json").map(
                ({ detail, ...summary }) => summary,
              );
            } else {
              status = 404;
              data = { error: "Mock not found", path: pathname };
            }
          } else if (resource === "shop") {
            // Магазин (корзина по cart_redesign): каталог с вариантами и
            // остатками, точки выдачи для карты, checkout — мок-заказ.
            if (segments[1] === "pickup-points") {
              data = readFile("pickup-points.json");
            } else if (segments[1] === "checkout" && req.method === "POST") {
              status = 201;
              data = {
                id: 1001,
                number: "TPU-2026-0101",
                status: "pending",
                totalPoints: 0,
                createdAt: new Date().toISOString(),
              };
              // Как реальный бэкенд: OrderStatusChanged (cart → pending)
              // → CQRS-хендлер → уведомление → SSE-пуш в открытые потоки.
              // Мок пушит то же самое, чтобы live-механика работала без
              // Nest: бейдж/тост приезжают мгновенно после оформления.
              broadcastNotification({
                id: Date.now(),
                userId: "mock",
                title: "Статус заказа изменён",
                message: "Заказ #1001: Корзина → Оформлен.",
                isRead: false,
                type: "info",
                linkType: "order",
                linkId: 1001,
                readAt: null,
                dedupeKey: `order:1001:pending:${Date.now()}`,
                createdAt: new Date().toISOString(),
              });
            } else if (segments[1] && /^\d+$/.test(segments[1])) {
              data = readFile("shop.json").find(
                (p) => p.id === parseInt(segments[1], 10),
              );
              if (!data) status = 404;
            } else {
              data = readFile("shop.json");
            }
          } else if (resource === "levels") {
            data = readFile("levels.json");
          } else if (resource === "user" && segments[1] === "me") {
            data = readFile("user.json");
          } else if (resource === "auth") {
            // Mock-ответы для auth-эндпоинтов, чтобы UI не падал
            if (segments[1] === "login") {
              data = { user: readFile("user.json"), token: "mock-jwt-token" };
            } else if (segments[1] === "test-login") {
              // DevLoginPage: { user } в формате AuthUser.
              data = {
                user: readFile("user.json"),
                token: "mock-jwt-token",
              };
            } else if (segments[1] === "logout") {
              data = { ok: true };
            } else if (segments[1] === "refresh") {
              data = { token: "mock-jwt-token-refreshed" };
            } else {
              status = 404;
              data = { error: "Mock auth endpoint not found" };
            }
          } else if (resource === "users") {
            data = readFile("user.json");
          } else if (resource === "notifications") {
            // Колокольчик шапки: список + отметки о прочтении
            // (read-all и :id/read) — мок подтверждает успех.
            // Центр уведомлений (аудит профиля, P0): page-форма —
            // постраничный контракт {items, total, totalUnread}
            // + GET /unread-count; DELETE /:id — успех.
            if (req.method === "PUT") {
              data = { success: true };
            } else if (req.method === "DELETE") {
              data = { success: true };
            } else if (segments[1] === "unread-count") {
              const all = readFile("notifications.json");
              data = { totalUnread: all.filter((n) => !n.isRead).length };
            } else if (url.searchParams.get("page")) {
              const all = readFile("notifications.json");
              const page = Math.max(
                1,
                parseInt(url.searchParams.get("page") || "1", 10),
              );
              const limit = Math.min(
                50,
                Math.max(
                  1,
                  parseInt(url.searchParams.get("limit") || "20", 10),
                ),
              );
              const unreadOnly = url.searchParams.get("unread") === "true";
              const filtered = unreadOnly ? all.filter((n) => !n.isRead) : all;
              const start = (page - 1) * limit;
              data = {
                items: filtered.slice(start, start + limit),
                total: filtered.length,
                page,
                limit,
                totalPages: Math.ceil(filtered.length / limit),
                totalUnread: all.filter((n) => !n.isRead).length,
              };
            } else {
              const limit = Math.min(
                50,
                Math.max(
                  1,
                  parseInt(url.searchParams.get("limit") || "50", 10),
                ),
              );
              data = readFile("notifications.json").slice(0, limit);
            }
          } else {
            status = 404;
            data = { error: "Mock not found", path: pathname };
          }
        } catch (err) {
          status = 500;
          data = { error: "Mock server error", message: err.message };
        }

        // Имитация сетевой задержки 200мс — похоже на реальный API
        setTimeout(() => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(data));
        }, 200);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const useMocks = env.VITE_USE_MOCKS === "true";

  // ── Общая БД на ВМ (декабрь 2026) ───────────────────────────────────────
  // Оба бэкенда задеплоены на 153.51.167.171 (Docker + общая PostgreSQL).
  // Наружу ВМ отдаёт только HTTPS 443: /api, /admin-api, /uploads; порты
  // 3000/3001 — loopback, БД — внутри Docker-сети. Поэтому прокси Vite
  // теперь умеет ходить и на удалённую ВМ, и на локальный бэкенд:
  //
  //   VITE_API_URL      — путь ДЛЯ БРАУЗЕРА: всегда '/api' (относительный,
  //                       запросы идут через прокси → никаких CORS).
  //   VITE_PROXY_TARGET — реальный upstream:
  //     сценарий A: https://153.51.167.171 — задеплоенный backend на ВМ
  //                 (общая БД; локально поднимать ничего не надо);
  //     сценарий B: http://localhost:3000 — свой бэкенд + SSH-туннель
  //                 к общей БД (tunnel.ps1 + apps/backend/.env).
  const rawTarget = env.VITE_PROXY_TARGET || env.VITE_API_URL || "";
  const upstream = /^https?:\/\//.test(rawTarget)
    ? rawTarget
    : "http://localhost:3000";

  // TLS к ВМ: сервер проверяется публичным сертификатом tpu-api.crt
  // (лежит рядом с vite.config.js; копия из репозитория siblions) при
  // постоянном имени tpu-api.internal — не зависит от IP, как у админки.
  // VITE_PROXY_TLS=false — временный аварийный обход, не оставляй включённым.
  const remoteTls = upstream.startsWith("https://");
  const verifyTls = env.VITE_PROXY_TLS !== "false";
  const tlsAgent =
    remoteTls && verifyTls
      ? new Agent({
          ca: fs.readFileSync(path.resolve(__dirname, "tpu-api.crt")),
          servername: "tpu-api.internal",
        })
      : null;
  const makeProxy = () => {
    const entry = { target: upstream, changeOrigin: true };
    if (tlsAgent) entry.agent = tlsAgent;
    else if (remoteTls) entry.secure = false; // VITE_PROXY_TLS=false
    return entry;
  };

  return {
    plugins: [react(), ...(useMocks ? [mockApiPlugin()] : [])],

    // Когда бэкенд живой — VITE_USE_MOCKS=false, прокси направляет /api и
    // /uploads на upstream (ВМ или localhost:3000). Когда бэкенд мёртв —
    // VITE_USE_MOCKS=true, моки отдаются middleware'ем.
    server: {
      port: 5173,
      strictPort: true,
      host: true,
      ...(useMocks
        ? {}
        : {
            proxy: {
              "/api": makeProxy(),
              "/uploads": makeProxy(),
            },
          }),
    },

    // Совместимость со старым import-ом './App' без расширения
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    },
  };
});
