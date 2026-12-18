import React from "react";
import ReactDOM from "react-dom/client";
// Канонический блок токенов — первым (DESIGN.md §12/§13.2): шапка и футер
// рендерятся на каждой странице, токены должны быть в глобальном скоупе
// до легаси-переменных index.css.
import "./pages/tokens.css";
import "./index.css";
import "./fonts.css";
import App from "./App.jsx";

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
