/**
 * EventResponseDto — то, что отдаётся наружу как мероприятие.
 *
 * ВАЖНО: формат СТРОГО совпадает с apps/user-site/src/mocks/events.json,
 * чтобы переключение мок→бэкенд прошло незаметно для фронта.
 *
 * B-013: maxParticipants отдаётся фронту (проверка лимита на UI).
 * B-017: tier — масштаб для матрицы начисления (справочно).
 *
 * ЭТАП Р3 (F-130):
 *   • sport — вид спорта из поля sport (название, иконка, цвет — фолбэк
 *     обложки D2); category оставлен для совместимости старого фронта;
 *   • coverUrl — публичный URL обложки; NULL → фронт рисует фолбэк
 *     (иконка + цвет вида спорта);
 *   • teamConfig — ЭФФЕКТИВНАЯ конфигурация команд (событие
 *     переопределяет, иначе наследуется от вида спорта);
 *   • myTeam — активная заявка/членство текущего пользователя в команде
 *     этого события (логика записи: члену команды индивидуальная запись
 *     не нужна — команды собирают и из индивидуальных игроков вне сайта).
 */
export class EventResponseDto {
  id!: number;
  title!: string;
  description!: string;
  fullDescription!: string | null;
  eventType!: string;
  category!: string | null;
  /** Р3 (F-130): вид спорта целиком (фолбэк-обложка + конфиг команд). */
  sport!: {
    id: number;
    code: string;
    name: string;
    isTeam: boolean;
    teamMinSize: number | null;
    teamMaxSize: number | null;
    icon: string;
    color: string;
  } | null;
  /** Р3 (F-130): публичный URL обложки (NULL → фолбэк по виду спорта, D2). */
  coverUrl!: string | null;
  status!: string;
  startDate!: string;
  endDate!: string | null;
  registrationDeadline!: string;
  participantPoints!: number;
  fanPoints!: number;
  maxParticipants!: number | null;
  // Вопрос 1 аудита: price удалён (участие бесплатное).
  duration!: string | null;
  level!: string | null;
  rules!: string | null;
  equipment!: string | null;
  address!: string | null;
  location!: string;
  format!: string | null;
  requirements!: string | null;
  contactEmail!: string | null;
  contactPhone!: string | null;
  teamName!: string | null;
  tier!: string;
  /** Р3 (F-130): эффективная конфигурация команд на событии. */
  teamConfig!: {
    allowTeams: boolean;
    minSize: number | null;
    maxSize: number | null;
    maxTeams: number | null;
    /** true — состав переопределён на событии, false — унаследован от вида спорта. */
    overridden: boolean;
  };
  /** Р3 (логика записи): активная команда текущего пользователя на событии. */
  myTeam!: {
    id: number;
    name: string;
    status: "pending" | "approved";
    isCaptain: boolean;
  } | null;
  currentParticipants!: number;
  currentFans!: number;
  isRegistered!: boolean;
  registrationType!: string | null;
  userRegistration!: {
    id: number;
    role: string;
    status: string;
    isCaptain: boolean;
    registeredAt: string;
  } | null;
}
