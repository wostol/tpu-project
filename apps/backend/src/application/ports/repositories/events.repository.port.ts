/**
 * EventsRepositoryPort — порт репозитория мероприятий и регистраций (B-025).
 */

export interface EventRow {
  id: number;
  title: string;
  description: string;
  fullDescription: string | null;
  eventType: string;
  category: string | null;
  status: string;
  startDate: Date;
  endDate: Date | null;
  registrationDeadline: Date;
  participantPoints: number;
  fanPoints: number;
  maxParticipants: number | null;
  price: number;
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
  teamName: string | null;
  organizerId: string | null;
  /** B-017: масштаб для матрицы начисления. */
  tier: string;
}

export interface RegistrationRow {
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
  findAll(): Promise<EventRow[]>;
  findById(id: number): Promise<EventRow | null>;
  findByIdWithRegistrations(
    id: number,
  ): Promise<{ event: EventRow; registrations: RegistrationRow[] } | null>;
  findRegisteredByUserId(userId: string): Promise<EventRow[]>;
  findRegistration(
    userId: string,
    eventId: number,
  ): Promise<RegistrationRow | null>;
  findRegisteredEventIds(userId: string): Promise<Set<number>>;
  registerUser(data: RegisterData): Promise<RegistrationRow>;
  unregisterUser(userId: string, eventId: number): Promise<void>;
  countParticipants(eventId: number): Promise<number>;
  countFans(eventId: number): Promise<number>;
  hasCaptain(eventId: number): Promise<boolean>;
  /** B-018: отметка присутствия (статус attended + результат + флаги). */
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
