// services/authService.js
// Фаза 5 (F-009, 152-ФЗ): ПДн больше НЕ пишутся в localStorage.
// Раньше setUser() клал ФИО/email/группу в ключ "user_data" — любой XSS
// читал их. Теперь профиль живёт только в памяти (zustand) и приходит с
// сервера через GET /users и GET /profile/me.
// Также при загрузке модуля вычищаем legacy-ключ "user_data" и старый
// persist-снапшот с user — у пользователей, заходивших до фикса.
import { oauthRedirect, oauthCodeHandler } from "./AuthHandler.js";
import { API_BASE_URL } from "./config";
import { log, warn } from "./lib/logger";

/** Вычищаем ПДн, оставшиеся от старых версий (однократно при загрузке). */
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("user_data");
    const legacy = localStorage.getItem("auth-storage");
    if (legacy) {
      const parsed = JSON.parse(legacy);

      if (parsed?.state && "user" in parsed.state) {
        delete parsed.state.user;
        localStorage.setItem("auth-storage", JSON.stringify(parsed));
      }
    }
  } catch {
    /* повреждённый JSON — удаляем целиком */
    try {
      localStorage.removeItem("auth-storage");
    } catch {
      /* ignore */
    }
  }
}

class AuthService {
  login() {
    oauthRedirect();
  }

  async logout() {
    sessionStorage.removeItem("code_verifier");
    sessionStorage.removeItem("oauth_state");

    try {
      // Асинхронный запрос на бэкенд
      const response = await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        credentials: "include",
      });

      if (response.ok) {
        log("[AuthService] Server logout successful");
      } else {
        warn(
          "[AuthService] Server logout returned non-OK status:",
          response.status,
        );
      }
    } catch (error) {
      warn(
        "[AuthService] Server logout failed, but continuing with local cleanup:",
        error.message,
      );
    }
    // window.location.href = '/' удалён
  }

  async handleCallback(searchParams) {
    try {
      const result = oauthCodeHandler(searchParams);

      if (!result) {
        return false;
      }

      log("Processing OAuth callback...");
      const tokenData = await this.exchangeCodeForToken(
        result.code,
        result.codeVerifier,
        result.state,
      );

      // F-009: токен-ответ больше не персистится и не пишется в localStorage.
      // Профиль запросит authStore через GET /users (apiClient).
      return Boolean(tokenData);
    } catch (err) {
      warn("OAuth callback error:", err?.message);
      return false;
    }
  }

  async exchangeCodeForToken(code, codeVerifier, state) {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify({
        code: code,
        codeVerifier: codeVerifier,
        state: state || undefined,
      }),
    });

    if (!response.ok) {
      // B-002: раньше терялось тело ошибки бэкенда (NestJS отдаёт { message }
      // или { message: [...] }). Теперь парсим и склеиваем массив.
      let serverMessage = `Ошибка ${response.status}`;
      try {
        const errData = await response.json();
        serverMessage = Array.isArray(errData.message)
          ? errData.message.join("; ")
          : errData.message || serverMessage;
      } catch {
        /* тело не JSON — оставляем статус */
      }
      throw new Error(serverMessage);
    }

    const data = await response.json();
    return data;
  }
}

export default new AuthService();
