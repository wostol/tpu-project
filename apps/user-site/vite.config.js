import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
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
 * - script-src 'self' — без 'unsafe-inline' и 'unsafe-eval';
 * - style-src 'unsafe-inline' — CSS-in-JS/инлайн-стили компонентов;
 * - img-src 'self' data: https: — постеры/аватары могут приходить с CDN;
 * - connect-src 'self' — API ходит через прокси того же origin
 *   (обмен code↔token с oauth.tpu.ru выполняет бэкенд, а не фронт);
 * - font-src 'self' data: — локальные шрифты Kontora.
 *
 * Если фронт раздаётся через Nginx — продублируйте политику заголовком:
 *   add_header Content-Security-Policy "...";
 * (заголовок сильнее меты; тогда мету можно убрать).
 */
const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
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
              data = events.filter((e) => user.registeredEvents.includes(e.id));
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
            if (req.method === "POST" && segments[2] === "members") {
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
          } else if (resource === "shop") {
            // Магазин (Э3/Э5): каталог товаров с вариантами + остатками,
            // точки выдачи (D17) и checkout — мок возвращает готовый заказ.
            if (segments[1] === "pickup-points") {
              data = readFile("shop-pickup-points.json");
            } else if (segments[1] === "checkout" && req.method === "POST") {
              status = 201;
              const created = readFile("orders.json")[0];
              data = { ...created, ...created.detail, status: "pending" };
            } else {
              data = readFile("shop.json");
            }
          } else if (resource === "profile") {
            // Личный кабинет (аудит вкладки «Баллы»): /me, /points
            // (с пагинацией, как NestJS-контроллер), /orders, /orders/:id.
            if (segments[1] === "me") {
              data = readFile("profile-me.json");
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
              const all = readFile("points.json");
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
          } else if (resource === "levels") {
            data = readFile("levels.json");
          } else if (resource === "user" && segments[1] === "me") {
            data = readFile("user.json");
          } else if (resource === "auth") {
            // Mock-ответы для auth-эндпоинтов, чтобы UI не падал
            if (segments[1] === "login") {
              data = { user: readFile("user.json"), token: "mock-jwt-token" };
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
  const backendUrl = env.VITE_API_URL ?? "http://localhost:3000";

  return {
    plugins: [react(), ...(useMocks ? [mockApiPlugin()] : [])],

    // Когда бэкенд живой — VITE_USE_MOCKS=false, прокси направляет /api на бэк.
    // Когда бэкенд мёртв — VITE_USE_MOCKS=true, моки отдаются middleware'ем.
    server: {
      port: 5173,
      host: true,
      ...(useMocks
        ? {}
        : {
            proxy: {
              "/api": {
                target: backendUrl,
                changeOrigin: true,
              },
              "/uploads": {
                target: backendUrl,
                changeOrigin: true,
              },
            },
          }),
    },

    // Совместимость со старым import-ом './App' без расширения
    resolve: {
      extensions: [".tsx", ".ts", ".jsx", ".js", ".json"],
    },
  };
});
