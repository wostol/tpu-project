import { create } from "zustand";
import { error as logError } from "../lib/logger";
import { apiRequest } from "../auth/apiClient";
// Регистрация на мероприятие создаёт уведомление «Регистрация
// подтверждена» на бэкенде — тянем бейдж сразу после успешного POST,
// не дожидаясь опроса/перезагрузки (общий стор уведомлений).
import useNotificationsStore from "../notifications/notificationsStore";

const normalizeEvent = (raw) => {
  if (!raw) return null;

  const start = new Date(raw.startDate);
  const end = new Date(raw.endDate);
  const durationMs = end - start;
  const hours = Math.floor(durationMs / (1000 * 60 * 60));
  const minutes = Math.round((durationMs % (1000 * 60 * 60)) / (1000 * 60));
  const duration = minutes > 0 ? `${hours} ч. ${minutes} мин.` : `${hours} ч.`;

  const reg = raw.userRegistration || {};

  // Р3 (F-130): конфигурация команд — эффективная (событие переопределяет,
  // иначе дефолт вида спорта); myTeam — активная команда пользователя
  // на этом событии (логика записи: члену команды форма индивидуальной
  // записи не показывается).
  const teamConfig = raw.teamConfig ?? {
    allowTeams: raw.allowTeams ?? raw.sport?.isTeam ?? false,
    minSize: raw.teamMinSize ?? raw.sport?.teamMinSize ?? null,
    maxSize: raw.teamMaxSize ?? raw.sport?.teamMaxSize ?? null,
    maxTeams: raw.maxTeams ?? null,
  };

  return {
    id: raw.uuid || raw.id,
    title: raw.title,
    description: raw.description || "",
    fullDescription: raw.fullDescription || raw.description || "",

    myRole: raw.myRole || raw.registrationType || reg.role || "participant",
    registeredAt: raw.registeredAt || reg.registeredAt || raw.createdAt || null,
    teamName: raw.teamName || reg.teamName || null,

    // Р3 (F-130): вид спорта (карточка, фолбэк-обложка, конфиг команд).
    sport: raw.sport ?? null,
    coverUrl: raw.coverUrl ?? null,
    teamConfig,
    myTeam: raw.myTeam ?? null,

    startDate: raw.startDate,
    endDate: raw.endDate,
    duration,
    location: raw.location || "Адрес не указан",
    organizerId: raw.organizerId,
    participantPoints: raw.participantPoints || 0,
    fanPoints: raw.fanPoints || 0,
    maxParticipants: raw.maxParticipants || 0,
    currentParticipants: raw.currentParticipants || 0,
    currentFans: raw.currentFans || 0,

    isRegistered: Boolean(raw.isRegistered || reg.status),
    userRegistration: reg,

    status: raw.status || "registration",
    eventType: raw.eventType || "event",
    registrationDeadline: raw.registrationDeadline || null,

    level: raw.level || "Не указан",
    requirements: raw.requirements || "Не указаны",
    rules: raw.rules || "Не указаны",
    equipment: raw.equipment || "Не требуется",
    contactEmail: raw.contactEmail || null,
    contactPhone: raw.contactPhone || null,
    organizer: raw.organizerId ? `ID: ${raw.organizerId}` : "Не указан",
    rewardsPoints: raw.participantPoints || 0,
  };
};

const useEventStore = create((set, get) => ({
  events: [],
  loading: false,
  error: null,
  selectedEvent: null,

  fetchEvents: async () => {
    set({ loading: true, error: null });
    try {
      const data = await apiRequest("/events", { method: "GET" });
      const normalized = Array.isArray(data)
        ? data.map(normalizeEvent).filter(Boolean)
        : [];
      set({ events: normalized, loading: false });
      return normalized;
    } catch (error) {
      set({ error: error.message, loading: false });
      return [];
    }
  },

  fetchMyEvents: async () => {
    set({ loading: true, error: null });
    try {
      // Багфикс #2: готовый /events/my вместо загрузки всех событий и
      // фильтрации на клиенте (меньше трафик, нет N+1 дозагрузки деталей).
      const data = await apiRequest("/events/my", { method: "GET" });
      const normalized = (Array.isArray(data) ? data : [])
        .map(normalizeEvent)
        .filter(Boolean);
      set({ events: normalized, loading: false });
      return normalized;
    } catch (error) {
      set({ error: error.message, loading: false });
      return [];
    }
  },

  fetchEventById: async (id, skipLoadingState = false) => {
    if (!id) {
      logError("[eventStore] fetchEventById called without id");
      return null;
    }

    if (!skipLoadingState) {
      set({ loading: true, error: null });
    }

    try {
      const rawData = await apiRequest(`/events/${id}`, {
        method: "GET",
      });

      const normalized = normalizeEvent(rawData);

      if (!normalized || !normalized.id) {
        logError("[eventStore] Event has no ID:", rawData);
        if (!skipLoadingState) {
          set({
            loading: false,
            error: "Invalid event data",
            selectedEvent: null,
          });
        }
        return null;
      }

      set((state) => {
        const existingIndex = state.events.findIndex(
          (e) => e.id === normalized.id,
        );

        const mergedEvent =
          existingIndex !== -1
            ? { ...state.events[existingIndex], ...normalized }
            : normalized;

        const newEvents =
          existingIndex !== -1
            ? state.events.map((e, i) =>
                i === existingIndex ? mergedEvent : e,
              )
            : [...state.events, mergedEvent];

        return {
          selectedEvent: mergedEvent,
          events: newEvents,
          loading: skipLoadingState ? state.loading : false,
        };
      });

      return normalized;
    } catch (error) {
      if (!skipLoadingState) {
        set({ error: error.message, loading: false, selectedEvent: null });
      }
      return null;
    }
  },

  fetchEventDetailsOnly: async (id) => get().fetchEventById(id),

  getEventFromList: (id) => {
    const { events } = get();
    return events.find((e) => e.id === id) || null;
  },

  updateEvent: (id, updates) => {
    set((state) => ({
      events: state.events.map((e) => (e.id === id ? { ...e, ...updates } : e)),
      selectedEvent:
        state.selectedEvent?.id === id
          ? { ...state.selectedEvent, ...updates }
          : state.selectedEvent,
    }));
  },

  // Регистрация/отписка НЕ трогают глобальный loading/error: на детальной
  // странице это мигание скелетона на всю страницу и «Мероприятие не
  // найдено» после сбоя. Ошибку ловит и показывает сам компонент
  // (RegistrationCard/MyEvents), успех — тихий рефреш (skipLoadingState).
  registerForEvent: async (eventId, registrationType) => {
    const result = await apiRequest(`/events/${eventId}/register`, {
      method: "POST",
      body: JSON.stringify({ eventId, registrationType }),
    });
    // Тихий рефреш: isRegistered/userRegistration приходят без скелетона.
    await get().fetchEventById(eventId, true);
    // Уведомление «Регистрация подтверждена» уже создано на бэкенде —
    // обновляем бейдж/список сразу (мутация своими руками → рефетч).
    useNotificationsStore.getState().refresh();
    return result;
  },

  unsubscribeFromEvent: async (eventId) => {
    await apiRequest(`/events/${eventId}/unregister`, { method: "DELETE" });
    // Багфикс «страница ломается после отписки»: раньше здесь обнулялся
    // selectedEvent и событие вырезалось из списка — детальная страница
    // падала в «Мероприятие не найдено». Теперь — тихий рефреш: страница
    // живёт, isRegistered=false приходит актуальным. Список «моих
    // мероприятий» пересобирается своим fetchMyEvents (MyEvents.jsx).
    await get().fetchEventById(eventId, true);
    return { success: true };
  },

  clearSelectedEvent: () =>
    set({ selectedEvent: null, error: null, loading: false }),
  clearError: () => set({ error: null }),
}));

export const useEvents = () => useEventStore((state) => state.events);
export const useEventLoading = () => useEventStore((state) => state.loading);
export const useEventError = () => useEventStore((state) => state.error);
export const useSelectedEvent = () =>
  useEventStore((state) => state.selectedEvent);
export default useEventStore;
