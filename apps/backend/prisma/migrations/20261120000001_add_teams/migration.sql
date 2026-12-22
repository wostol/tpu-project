-- Функция: регистрация команды с капитаном + одобрение заявок.
-- Капитан создаёт команду → пользователи подают заявку (pending) →
-- капитан одобряет (approved + авто-регистрация на мероприятие) / отклоняет.
-- TeamMember.isCaptain фиксирует капитанство для бонуса +30 баллов.

CREATE TABLE "Team" (
  "id"         SERIAL PRIMARY KEY,
  "eventId"    INTEGER NOT NULL,
  "name"       VARCHAR(255) NOT NULL,
  "captainId"  INTEGER NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Team_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE,
  CONSTRAINT "Team_captainId_fkey" FOREIGN KEY ("captainId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "Team_eventId_name_key" UNIQUE ("eventId", "name")
);
CREATE INDEX "Team_eventId_idx" ON "Team"("eventId");

CREATE TABLE "TeamMember" (
  "id"        SERIAL PRIMARY KEY,
  "teamId"    INTEGER NOT NULL,
  "userId"    INTEGER NOT NULL,
  "status"    VARCHAR(20) NOT NULL DEFAULT 'pending',
  "isCaptain" BOOLEAN NOT NULL DEFAULT false,
  "joinedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE,
  CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  CONSTRAINT "TeamMember_teamId_userId_key" UNIQUE ("teamId", "userId")
);
CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");
