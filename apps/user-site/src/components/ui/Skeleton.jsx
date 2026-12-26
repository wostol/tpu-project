import React from "react";
import "./Skeleton.css";

// Универсальный скелетон для карточки мероприятия
export const EventCardSkeleton = () => (
  <div className="skeleton-event-card">
    <div className="skeleton-image"></div>
    <div className="skeleton-content">
      <div className="skeleton-title"></div>
      <div className="skeleton-date"></div>
      <div className="skeleton-description"></div>
      <div className="skeleton-footer">
        <div className="skeleton-button"></div>
      </div>
    </div>
  </div>
);

// Скелетон для страницы профиля
export const ProfileSkeleton = () => (
  <div className="skeleton-profile">
    <div className="skeleton-profile-header">
      <div className="skeleton-avatar"></div>
      <div className="skeleton-profile-info">
        <div className="skeleton-name"></div>
        <div className="skeleton-email"></div>
      </div>
    </div>
    <div className="skeleton-profile-stats">
      <div className="skeleton-stat-item"></div>
      <div className="skeleton-stat-item"></div>
      <div className="skeleton-stat-item"></div>
    </div>
    <div className="skeleton-profile-content">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="skeleton-list-item"></div>
      ))}
    </div>
  </div>
);

// Скелетон для списка мероприятий
export const EventsListSkeleton = ({ count = 6 }) => (
  <div className="skeleton-events-grid">
    {[...Array(count)].map((_, i) => (
      <EventCardSkeleton key={i} />
    ))}
  </div>
);

// Скелетон для корзины
export const CartSkeleton = () => (
  <div className="skeleton-cart">
    <div className="skeleton-cart-items">
      {[...Array(3)].map((_, i) => (
        <div key={i} className="skeleton-cart-item">
          <div className="skeleton-cart-image"></div>
          <div className="skeleton-cart-info">
            <div className="skeleton-cart-title"></div>
            <div className="skeleton-cart-price"></div>
          </div>
        </div>
      ))}
    </div>
    <div className="skeleton-cart-summary">
      <div className="skeleton-summary-line"></div>
      <div className="skeleton-summary-line"></div>
      <div className="skeleton-summary-total"></div>
      <div className="skeleton-checkout-button"></div>
    </div>
  </div>
);

// Скелетон для деталей мероприятия
export const EventDetailSkeleton = () => (
  <div className="skeleton-event-detail">
    <div className="skeleton-detail-image"></div>
    <div className="skeleton-detail-content">
      <div className="skeleton-detail-title"></div>
      <div className="skeleton-detail-date"></div>
      <div className="skeleton-detail-description"></div>
      <div className="skeleton-detail-description-line"></div>
      <div className="skeleton-detail-description-line"></div>
      <div className="skeleton-register-button"></div>
    </div>
  </div>
);

// Скелетон для магазина
export const ShopSkeleton = ({ count = 8 }) => (
  <div className="skeleton-shop-grid">
    {[...Array(count)].map((_, i) => (
      <div key={i} className="skeleton-shop-item">
        <div className="skeleton-shop-image"></div>
        <div className="skeleton-shop-title"></div>
        <div className="skeleton-shop-price"></div>
        <div className="skeleton-shop-button"></div>
      </div>
    ))}
  </div>
);

// Задача 4/5: скелетон главной — наследует секции страницы (hero + сетки).
export const HomeSkeleton = () => (
  <div className="skeleton-home">
    <div className="skeleton-home-hero"></div>
    <div className="skeleton-home-grid">
      {[...Array(3)].map((_, i) => (
        <div key={i} className="skeleton-home-card"></div>
      ))}
    </div>
    <div className="skeleton-home-grid skeleton-home-grid--4">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="skeleton-home-card"></div>
      ))}
    </div>
  </div>
);

// Задача 4: скелетон страницы «Правила и уровни» — таблица + матрица + блоки.
export const LevelsSkeleton = () => (
  <div className="skeleton-levels">
    <div className="skeleton-levels-title" />
    <div className="skeleton-levels-table">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="skeleton-levels-row" />
      ))}
    </div>
    <div className="skeleton-levels-matrix" />
    <div className="skeleton-levels-block" />
  </div>
);

// Задача 4: скелетон деталей заказа — шапка + состав + итог.
export const OrderDetailSkeleton = () => (
  <div className="skeleton-order-detail">
    <div className="skeleton-order-head">
      <div className="skeleton-order-id" />
      <div className="skeleton-order-status" />
    </div>
    {/* Степпер — самая узнаваемая зона страницы: полоса вех до позиций */}
    <div className="skeleton-order-stepper" />
    <div className="skeleton-order-items">
      {[...Array(2)].map((_, i) => (
        <div key={i} className="skeleton-order-item">
          <div className="skeleton-order-thumb" />
          <div className="skeleton-order-line">
            <div className="skeleton-order-name" />
            <div className="skeleton-order-meta" />
          </div>
        </div>
      ))}
    </div>
    <div className="skeleton-order-total" />
  </div>
);

// Базовый скелетон-контейнер для обёртки страниц
export const PageSkeleton = ({ children, className = "" }) => (
  <div className={`skeleton-page-container ${className}`}>{children}</div>
);

export default PageSkeleton;
