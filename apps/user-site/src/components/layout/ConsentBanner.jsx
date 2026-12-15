import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import useAuthStore from "../../auth/authStore";
import { apiRequest } from "../../auth/apiClient";
import { error as logError } from "../../lib/logger";
import "./ConsentBanner.css";

/**
 * ConsentBanner — Р3 (F-133, D10): нижняя плашка согласия на обработку
 * персональных данных при первом входе.
 *
 *   • факт (дата + версия + источник) фиксируется в БД:
 *     PUT /api/profile/pd-consent → User.pdConsentAt/Version/Source;
 *   • показывается, пока факт не зафиксирован (GET /profile/me →
 *     pdConsent === null); после «Принимаю» — никогда больше;
 *   • «Подробнее» → полная страница /consent;
 *   • закрытие без согласия скрывает плашку до конца сессии
 *     (sessionStorage) — при следующем входе спросим снова.
 */
const DISMISS_KEY = "pd-consent-dismissed";

const ConsentBanner = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [visible, setVisible] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState(null);

  const checkConsent = useCallback(async () => {
    if (!isAuthenticated) {
      setVisible(false);
      return;
    }
    if (sessionStorage.getItem(DISMISS_KEY) === "1") {
      setVisible(false);
      return;
    }
    try {
      const profile = await apiRequest("/profile/me", { method: "GET" });
      // pdConsent === null → согласие ещё не фиксировалось.
      setVisible(!profile?.pdConsent);
    } catch (e) {
      // Профиль недоступен (сетевая ошибка) — молча не спрашиваем:
      // спросим при следующей успешной загрузке.
      logError("Не проверить согласие на ПДн:", e?.message);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    checkConsent();
  }, [checkConsent]);

  const accept = async () => {
    setAccepting(true);
    setError(null);
    try {
      await apiRequest("/profile/pd-consent", {
        method: "PUT",
        body: JSON.stringify({ source: "banner" }),
      });
      setVisible(false); // факт зафиксирован — больше не показываем
    } catch (e) {
      setError(e?.message || "Не удалось сохранить согласие");
    } finally {
      setAccepting(false);
    }
  };

  const dismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      className="consent-banner"
      role="region"
      aria-label="Согласие на обработку персональных данных"
    >
      <div className="consent-banner__text">
        <strong>Обработка персональных данных.</strong> Продолжая пользоваться
        сайтом, вы соглашаетесь с обработку персональных данных в рамках
        программы «Сибирские львы» ТПУ — баллы, регистрации на мероприятия и
        заказы.{" "}
        <Link to="/consent" className="consent-banner__link">
          Подробные условия
        </Link>
        {error && <span className="consent-banner__error"> {error}</span>}
      </div>
      <div className="consent-banner__actions">
        <button
          type="button"
          className="consent-banner__accept"
          onClick={accept}
          disabled={accepting}
        >
          {accepting ? "Сохраняем…" : "Принимаю"}
        </button>
        <button
          type="button"
          className="consent-banner__close"
          onClick={dismiss}
          aria-label="Скрыть плашку до конца сессии"
          title="Скрыть до конца сессии"
          disabled={accepting}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export default ConsentBanner;
