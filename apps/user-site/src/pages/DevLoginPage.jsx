import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import useAuthStore from "../auth/authStore";

/*
 * Dev-login — ВРЕМЕННАЯ страница для ручной проверки функций сайта,
 * пока TPU OAuth недоступен из дев-окружения. Оставлена по требованию.
 *
 * Фаза 5 (F-009): ПДн больше не пишутся в localStorage (убран
 * authService.setUser) — профиль живёт только в zustand-сторе и приходит
 * с бэкенда. Пароли совпадают с сидом (apps/backend/prisma/seed.ts).
 */
const TEST_ACCOUNTS = [
  {
    label: "УЧАСТНИК + КАПИТАН (680 баллов, Серебряный лев)",
    email: "user@tpu.ru",
    password: "user123",
    description:
      "Иван Петров, ИШИТР, 8А92 — капитан «Томичи», заказы, отметки присутствия",
  },
  {
    label: "КАПИТАН «СНЕЖНЫЕ БАРСЫ» (2750 баллов, Золотой лев)",
    email: "captain@tpu.ru",
    password: "captain123",
    description: "Мария Ковалёва — команда с заявками pending на одобрение",
  },
  {
    label: "БОЛЕЛЬЩИК (40 баллов)",
    email: "fan@tpu.ru",
    password: "fan123",
    description: "Дмитрий Сидоров — записи болельщиком, минимум баллов",
  },
  {
    label: "АДМИНИСТРАТОР",
    email: "admin@tpu.ru",
    password: "admin123",
    description: "Управление мероприятиями, магазином, отметка присутствия",
  },
  {
    label: "СОТРУДНИК ФФК (роль PF)",
    email: "pf@tpu.ru",
    password: "pf123",
    description: "Кафедра физвоспитания — экспорт бонусов по физ-ре",
  },
];

export default function DevLoginPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(null);
  const [error, setError] = useState(null);

  async function handleLogin(email, password) {
    setLoading(email);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/test-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || `Ошибка ${response.status}`);
      }

      const data = await response.json();

      // Обновляем Zustand store. persist сохранит только isAuthenticated
      // (F-009: без ПДн). Профиль догрузится checkAuth'ом при перезагрузке.
      useAuthStore.setState({
        isAuthenticated: true,
        user: data.user,
        loading: false,
        error: null,
      });

      // Багфикс «аватар и уведомления не обновляются после входа»: ответ
      // test-login содержит только {id, email, role} — без имени/фамилии,
      // поэтому инициалы аватара пусты. Тянем полный профиль сразу
      // (GET /users), не дожидаясь перезагрузки страницы.
      await useAuthStore.getState().refreshUser();

      // Редирект на главную (без reload — store change уже триггерит re-render)
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div
      style={{
        maxWidth: "480px",
        margin: "60px auto",
        padding: "0 20px",
        fontFamily: "Kontora, sans-serif",
      }}
    >
      <h1 style={{ fontSize: "24px", marginBottom: "8px" }}>Тестовый вход</h1>
      <p style={{ color: "#666", marginBottom: "24px", fontSize: "14px" }}>
        Временная страница для разработки и ручной проверки функций, пока TPU
        OAuth недоступен. Пароли совпадают с сидом базы.
      </p>
      {TEST_ACCOUNTS.map((acc) => (
        <button
          key={acc.email}
          onClick={() => handleLogin(acc.email, acc.password)}
          disabled={loading !== null}
          style={{
            display: "block",
            width: "100%",
            padding: "16px",
            marginBottom: "12px",
            border: "1px solid #ddd",
            borderRadius: "8px",
            background: loading === acc.email ? "#f0f0f0" : "white",
            cursor: loading !== null ? "wait" : "pointer",
            textAlign: "left",
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: "4px" }}>
            {acc.label}
          </div>
          <div style={{ color: "#666", fontSize: "13px" }}>
            {acc.email} · {acc.description}
          </div>
        </button>
      ))}
      {error && (
        <div
          style={{
            marginTop: "16px",
            padding: "12px",
            background: "#fee",
            borderRadius: "6px",
            color: "#c00",
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}
