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
 *
 * ЗАКРЫТИЕ ГЭПОВ «МОИ МЕРОПРИЯТИЙ» (Г-1/Г-2/Г-4):
 *   • userRegistration — ПОЛНАЯ строка регистрации: добавлены result,
 *     pointsAwarded, hasNomination, isInUniversityTeam («квитанция
 *     достижения» для вкладки «Прошедшие») и cancelledAt, cancelReason
 *     (группа «Отменённые записи»). Афиша не затронута: для неё
 *     userRegistration остаётся только АКТИВНОЙ строкой;
 *   • season — сезон события по startDate (правило shared/semester.ts:
 *     осень 1.09–31.01, весна 1.02–31.08) — то же значение, что считал
 *     фронт зеркалом trophySeasons.js; теперь из единого источника.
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
  /** Г-4: сезон события (осень/весна) — по дате старта, «Мои мероприятия». */
  season!: { code: string; label: string };
  isRegistered!: boolean;
  registrationType!: string | null;
  userRegistration!: {
    id: number;
    role: string;
    status: string;
    isCaptain: boolean;
    /** Г-2: результат участия (participation | prize | winner) — фиксируется отметкой присутствия. */
    result: string | null;
    /** Г-2: начислено баллов за это событие (идемпотентность повторной отметки). */
    pointsAwarded: number;
    /** Г-2: бонусные флаги отметки (ТЗ табл. 19). */
    hasNomination: boolean;
    isInUniversityTeam: boolean;
    registeredAt: string;
    /** Г-1: момент/причина отмены (null для активной строки). */
    cancelledAt: string | null;
    cancelReason: string | null;
  } | null;
}
