import { create } from "zustand";
import { apiRequest } from "../auth/apiClient";
import { error as logError } from "../lib/logger";

/**
 * teamsStore — единый источник команд события (zustand, паттерн eventStore).
 *
 * Зачем стор, а не локальный state TeamPanel: список команд нужен ДВУМ
 * частям страницы — sticky-рельсе (select «С командой») и полноширинной
 * секции #teams. Один fetch, одна мутация → оба блока обновляются
 * синхронно, без пропсов-лестниц.
 *
 * Контракт бэкенда (teams.controller.ts):
 *   GET    /events/:id/teams            — список (публичный, + myMembership)
 *   POST   /events/:id/teams {name}     — создать (капитан записывается сам)
 *   POST   /teams/:id/join              — заявка на вступление (модерация)
 *   POST   /teams/:id/members/:userId/approve|reject — решение капитана
 *   DELETE /teams/:id/leave             — выход; капитаном = роспуск
 *
 * PATCH /teams/:id (rename / isOpen / captainId) — контракт для секции
 * «Управление командой»: UI готов, метод появится на сервере (CHANGES.md).
 */

const teamsStore = create((set, get) => ({
  /** команды текущего события (ключ — eventId, чтобы пережить смену страницы) */
  teams: [],
  eventId: null,
  loading: false,
  error: null,

  fetchTeams: async (eventId) => {
    if (!eventId) return [];
    set({ loading: true, error: null, eventId });
    try {
      const data = await apiRequest(`/events/${eventId}/teams`, {
        method: "GET",
      });
      const teams = Array.isArray(data) ? data : [];
      set({ teams, loading: false });
      return teams;
    } catch (e) {
      logError("[teamsStore] fetchTeams:", e);
      set({ teams: [], error: e.message || "Не удалось загрузить команды", loading: false });
      return [];
    }
  },

  /** Тихий рефреш (без скелетона) — после мутаций. */
  refresh: async () => {
    const { eventId } = get();
    if (!eventId) return [];
    try {
      const data = await apiRequest(`/events/${eventId}/teams`, {
        method: "GET",
      });
      set({ teams: Array.isArray(data) ? data : [] });
      return data;
    } catch (e) {
      logError("[teamsStore] refresh:", e);
      return [];
    }
  },

  createTeam: async (eventId, name) => {
    const team = await apiRequest(`/events/${eventId}/teams`, {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    await get().refresh();
    return team;
  },

  joinTeam: async (teamId) => {
    const team = await apiRequest(`/teams/${teamId}/join`, { method: "POST" });
    await get().refresh();
    return team;
  },

  decideMember: async (teamId, userId, action) => {
    await apiRequest(`/teams/${teamId}/members/${userId}/${action}`, {
      method: "POST",
    });
    await get().refresh();
  },

  /** Выход участника / роспуск капитаном — один эндпоинт (§3.4 бэкенда). */
  leaveTeam: async (teamId) => {
    const result = await apiRequest(`/teams/${teamId}/leave`, {
      method: "DELETE",
    });
    await get().refresh();
    return result; // { ok: true, deleted?: true }
  },

  /**
   * Управление командой: rename / isOpen / передача капитанства.
   * Контракт PATCH /teams/:id — см. шапку файла.
   */
  updateTeam: async (teamId, patch) => {
    const team = await apiRequest(`/teams/${teamId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await get().refresh();
    return team;
  },

  reset: () => set({ teams: [], eventId: null, loading: false, error: null }),
}));

export const useTeams = () => teamsStore((s) => s.teams);
export const useTeamsLoading = () => teamsStore((s) => s.loading);
export const useTeamsError = () => teamsStore((s) => s.error);

export default teamsStore;
