import React from "react";
import { error as logError } from "../../lib/logger";

/**
 * F-020 (фаза 6, P0): Error Boundary на корневом уровне.
 * Раньше любой рендер-краш (например, GSAP в Header на экзотическом
 * браузере) оставлял белый экран без обратной связи. Теперь — фолбэк
 * с кнопкой «Попробовать снова» (сбрасывает границу без перезагрузки)
 * и полной перезагрузкой как планом Б.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(err, info) {
    // Логируем всегда: факт падения — не ПДн, нужен для диагностики.
    logError("[ErrorBoundary]", err, info?.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        style={{
          minHeight: "60vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          textAlign: "center",
          color: "#333",
        }}
        role="alert"
      >
        <svg
          width="64"
          height="64"
          viewBox="0 0 24 24"
          fill="#dc3545"
          aria-hidden="true"
          style={{ marginBottom: 16 }}
        >
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
        </svg>
        <h2 style={{ fontSize: "1.5rem", marginBottom: 8 }}>
          Что-то пошло не так
        </h2>
        <p
          style={{
            fontSize: "0.95rem",
            color: "#666",
            maxWidth: 420,
            marginBottom: 20,
          }}
        >
          Приложение упало с ошибкой. Попробуйте продолжить работу — если
          ошибка повторится, перезагрузите страницу.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={this.handleReset}
            style={{
              padding: "12px 20px",
              borderRadius: 8,
              border: "1px solid #003465",
              background: "#003465",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Попробовать снова
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              padding: "12px 20px",
              borderRadius: 8,
              border: "1px solid #ddd",
              background: "#fff",
              color: "#333",
              cursor: "pointer",
            }}
          >
            Перезагрузить страницу
          </button>
        </div>
        {import.meta.env.DEV && this.state.error && (
          <pre
            style={{
              marginTop: 24,
              padding: 12,
              background: "#f6f6f6",
              borderRadius: 8,
              fontSize: 12,
              textAlign: "left",
              maxWidth: 640,
              overflow: "auto",
            }}
          >
            {String(this.state.error?.message || this.state.error)}
          </pre>
        )}
      </div>
    );
  }
}

export default ErrorBoundary;
