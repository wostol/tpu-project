import "./App.css";
import Header from "./components/layout/Header";
import Footer from "./components/layout/Footer";
import Layout from "./components/layout/Layout";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
// F-021 (фаза 6): тяжёлые страницы грузятся лениво — ShopPage, CartPage,
// ProfilePage, EventDetail и остальные съедают бандл первого рендера.
import { lazy, Suspense } from "react";
import HomePage from "./pages/HomePage";
import DevLoginPage from "./pages/DevLoginPage";
import AuthInitializer from "./AuthInitializer";
import ProtectedRoute from "./ProtectedRoute";
// Р3 (F-133, D10): плашка согласия на обработку ПДн при первом входе.
import ConsentBanner from "./components/layout/ConsentBanner";
import { LoadingProvider } from "./context/PageLoadingContext";
import { BASE_URL } from "./config";
import ScrollToTop from "./components/ui/ScrollToTop";
import ScrollToHash from "./components/ui/ScrollToHash";
import ErrorBoundary from "./components/ui/ErrorBoundary";
import Loader from "./components/ui/Loader";
// Фундамент тем (DESIGN.md §2/§7): data-theme / data-contrast / data-font.
import { ThemeProvider } from "./theme/ThemeProvider";
// Глобальные тосты: один провайдер над приложением вместо локальных копий.
import { ToastProvider } from "./components/ui/Toast";

const EventsPage = lazy(() => import("./Events/EventsPage"));
const EventDetail = lazy(() => import("./Events/EventDetail"));
const ShopPage = lazy(() => import("./Shop/ShopPage"));
const CartPage = lazy(() => import("./Bag/CartPage"));
const ProfilePage = lazy(() => import("./Profile/ProfilePage"));
const FavoritesPage = lazy(() => import("./Favorite/MyEvents"));
const LevelsPage = lazy(() => import("./pages/LevelsPage"));
const OrderDetailPage = lazy(() => import("./pages/OrderDetailPage"));
const PrivacyPolicyPage = lazy(() =>
  import("./pages/LegalPages").then((m) => ({
    default: m.PrivacyPolicyPage,
  })),
);
const PersonalDataConsentPage = lazy(() =>
  import("./pages/LegalPages").then((m) => ({
    default: m.PersonalDataConsentPage,
  })),
);

function AppContent() {
  return (
    <Layout>
      <AuthInitializer>
        <Header />

        {/* id="app-main" — цель skip-link из шапки (WCAG 2.4.1).
            Отдельно от #main-content лендинга: свой id у глобального main
            исключает дубль id на главной. */}
        <main className="main-content" id="app-main">
          <div className="container-page">
            <ScrollToHash offset={88} />
            {/* F-020: краш любого компонента → фолбэк вместо белого экрана */}
            <ErrorBoundary>
              <Suspense fallback={<Loader message="Загрузка страницы..." />}>
                <Routes>
                  <Route path="/privacy" element={<PrivacyPolicyPage />} />
                  <Route
                    path="/consent"
                    element={<PersonalDataConsentPage />}
                  />
                  <Route path="/" element={<HomePage />} />

                  {/* Мероприятия — переехали с / на /events */}
                  <Route path="/events" element={<EventsPage />} />
                  <Route path="/event/:id" element={<EventDetail />} />
                  <Route path="/shop" element={<ShopPage />} />
                  <Route path="/dev-login" element={<DevLoginPage />} />
                  {/* Правила и уровни — публичная страница (без авторизации) */}
                  <Route path="/levels" element={<LevelsPage />} />
                  {/* Защищенные маршруты - только для авторизованных */}
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/favorites"
                    element={
                      <ProtectedRoute message="Для просмотра избранных мероприятий необходимо авторизоваться">
                        <FavoritesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/cart"
                    element={
                      <ProtectedRoute message="Для доступа к корзине необходимо авторизоваться">
                        <CartPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile/orders/:id"
                    element={
                      <ProtectedRoute>
                        <OrderDetailPage />
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        <Footer />
        {/* Р3 (F-133): показывается один раз — до фиксации факта в БД */}
        <ConsentBanner />
      </AuthInitializer>
    </Layout>
  );
}

function App() {
  return (
    <Router basename={BASE_URL}>
      <ThemeProvider>
        <ToastProvider>
          <ScrollToTop />
          <LoadingProvider>
            <AppContent />
          </LoadingProvider>
        </ToastProvider>
      </ThemeProvider>
    </Router>
  );
}

export default App;
