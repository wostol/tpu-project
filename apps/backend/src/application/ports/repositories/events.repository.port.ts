/**
 * EventsRepositoryPort — порт репозитория мероприятий и регистраций (B-025).
 *
 * ПОСЛЕ ЭТАПА 4 (миграции 20261212110000 + 20261213120000):
 *   • глобальной уникальности (userId, eventId) больше НЕТ — уникальна
 *     только АКТИВНАЯ пара (registered|attended) в SQL-индексе;
 *   • findRegistration возвращает АКТИВНУЮ регистрацию (повторный вход
 *     после отмены — D6: отменённая строка историей не мешает);
 *   • отмена — cancelRegistration (status='cancelled' + cancelledAt +
 *     cancelReason), НЕ удаление: строка остаётся историей;
 *   • К3 ИСПРАВЛЕН: капитанов на событии — сколько команд (Team.captainId
 *     держит «один капитан на команду»), event-уровневой проверки НЕТ.
 *
 * ЭТАП Р3 (F-130): EventRow несёт ВИД СПОРТА целиком (code/name/icon/color —
 * фолбэк-обложка афиши без coverKey, D2) и coverKey для настоящей обложки;
 * myTeam-членство (F-запись на мероприятие) — активная заявка/членство
 * пользователя в команде события.
 */

/** Э3 (D21/F-130): вид спорта для карточки и фолбэк-обложки. */
export interface SportInfo {
  id: number;
  code: string;
  name: string;
  isTeam: boolean;
  teamMinSize: number | null;
  teamMaxSize: number | null;
  /** Ключ карты иконок фронта («Volleyball», «Goal», …). */
  icon: string;
  /** Фолбэк-цвет обложки события без coverKey (D2). */
  color: string;
}

/** Р3: активное членство пользователя в команде события (pending/approved). */
export interface TeamMembershipInfo {
  teamId: number;
  teamName: string;
  status: "pending" | "approved";
  isCaptain: boolean;
}

export interface EventRow {
  id: number;
  title: string;
  description: string;
  fullDescription: string | null;
  eventType: string;
  /** Э2 (D21): выводится из вида спорта (Sport.name); учебным — null. */
  category: string | null;
  /** Р3 (F-130): вид спорта целиком (фолбэк-обложка + конфиг команд). */
  sport: SportInfo | null;
  /** Р3 (F-130): ключ обложки в хранилище; NULL → фолбэк по виду спорта. */
  coverKey: string | null;
  status: string;
  startDate: Date;
  endDate: Date | null;
  registrationDeadline: Date;
  participantPoints: number;
  fanPoints: number;
  maxParticipants: number | null;
  // Вопрос 1 аудита: поле price УДАЛЕНО — участие во всех мероприятиях
  // вуза бесплатное, оплата не собирается (миграция schema-diff:
  // prisma migrate dev --name drop_event_price_add_pickup_code).
  duration: string | null;
  level: string | null;
  rules: string | null;
  equipment: string | null;
  address: string | null;
  location: string;
  format: string | null;
  requirements: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  /** Выводимое поле: имя команды ПОЛЬЗОВАТЕЛЯ на этом событии
   * (появляется только в «моих мероприятиях»; в общем каталоге null). */
  teamName: string | null;
  organizerId: string | null;
  /** B-017: масштаб для матрицы начисления. */
  tier: string;
  /** Э2 (§3.2): конфигурация команд на событии (эффективные значения). */
  allowTeams: boolean | null;
  teamMinSize: number | null;
  teamMaxSize: number | null;
  /** Р3 (F-130): лимит команд на событии (сетка турнира). */
  maxTeams: number | null;
}

export interface RegistrationRow {
  id: number;
  userId: string;
  eventId: number;
  registrationType: string;
  status: string;
  isCaptain: boolean;
  result: string | null;
  pointsAwarded: number;
  hasNomination: boolean;
  isInUniversityTeam: boolean;
  registeredAt: Date;
  cancelledAt: Date | null;
  cancelReason: string | null;
}

export interface MarkAttendanceData {
  userId: string;
  eventId: number;
  result: string | null;
  isCaptain: boolean;
  hasNomination: boolean;
  isInUniversityTeam: boolean;
}

export interface RegisterData {
  userId: string;
  eventId: number;
  registrationType: "participant" | "fan";
  isCaptain: boolean;
}

export interface EventsRepositoryPort {
  /**
   * В3 (аудит): заблокировать строку события до конца транзакции
   * (SELECT ... FOR UPDATE). Вызывается ПЕРВЫМ внутри UoW регистрации —
   * параллельные регистрации выстраиваются в очередь и каждая считает
   * лимит по актуальным данным (гонка «check-then-act» исключена).
   */
  lockEventRow(eventId: number): Promise<void>;
  findAll(): Promise<EventRow[]>;
  findById(id: number): Promise<EventRow | null>;
  findByIdWithRegistrations(
    id: number,
  ): Promise<{ event: EventRow; registrations: RegistrationRow[] } | null>;
  findRegisteredByUserId(userId: string): Promise<EventRow[]>;
  /**
   * Г-1 (контракт «Мои мероприятия», ТЗ §3): события пользователя со
   * строкой регистрации С УЧЁТОМ ИСТОРИИ — на каждое событие ОДНА строка:
   * активная (registered|attended) приоритетнее, при её отсутствии
   * последняя отменённая (cancelled по убыванию id — повторный вход D6
   * создаёт новые строки, свежая отмена важнее). Отсюда UI берёт группу
   * «Отменённые записи», «Записаться снова» и прошлое «Вы отменили».
   * Отменённые организатором события (status=cancelled) включаются
   * (состояние ④ ТЗ §4); черновики (draft) не отдаются никогда.
   * Порядок — по startDate события (возрастание).
   */
  findRegisteredByUserIdWithHistory(
    userId: string,
  ): Promise<Array<{ event: EventRow; registration: RegistrationRow }>>;
  /**
   * Э4 (К1): АКТИВНАЯ регистрация (registered|attended). Отменённая
   * строка НЕ находится — «отписался → передумал» регистрируется новой.
   */
  findRegistration(
    userId: string,
    eventId: number,
  ): Promise<RegistrationRow | null>;
  findRegisteredEventIds(userId: string): Promise<Set<number>>;
  /**
   * Карта eventId → имя активной команды пользователя (pending|approved
   * членство). Для teamName в «моих мероприятиях» (выводимое поле).
   */
  findActiveTeamNamesByUser(userId: string): Promise<Map<number, string>>;
  /**
   * Р3 (логика записи): активное членство пользователя в команде
   * СОБЫТИЯ (pending|approved) — для myTeam в ответе API и блокировки
   * индивидуальной записи члену команды.
   */
  findActiveTeamMembership(
    userId: string,
    eventId: number,
  ): Promise<TeamMembershipInfo | null>;
  /**
   * Р3: карта eventId → активное членство пользователя (батч для списка,
   * без N+1 по каждому событию).
   */
  findActiveTeamMembershipsByUser(
    userId: string,
  ): Promise<Map<number, TeamMembershipInfo>>;
  /**
   * Э4 (К1): создание регистрации. Гонки держит частичный SQL-индекс
   * EventRegistration_active_pair_uniq — дубликат активной пары
   * бросает ConflictDomainError.
   */
  registerUser(data: RegisterData): Promise<RegistrationRow>;
  /**
   * Э4 (К1): отмена своей регистрации — UPDATE статуса с моментом и
   * причиной (строка остаётся историей, повторный вход разрешён).
   */
  cancelRegistration(
    userId: string,
    eventId: number,
    reason: string,
  ): Promise<void>;
  countParticipants(eventId: number): Promise<number>;
  countFans(eventId: number): Promise<number>;
  /**
   * К3 ИСПРАВЛЕН: просто число активных капитанских регистраций события
   * (их legitimately несколько — по одному на команду). Инвариант
   * «один капитан на команду» держит Team.captainId.
   */
  countCaptains(eventId: number): Promise<number>;
  /** B-018: отметка присутствия (по АКТИВНОЙ строке). */
  markAttended(data: MarkAttendanceData): Promise<void>;
  /** B-018: фиксация начисленных баллов (идемпотентность повторной отметки). */
  setPointsAwarded(
    userId: string,
    eventId: number,
    points: number,
  ): Promise<void>;
  /** B-023: масштаб мероприятия для матрицы начисления. */
  updateTier(eventId: number, tier: string): Promise<void>;
}
