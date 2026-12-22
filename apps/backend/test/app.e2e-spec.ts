/**
 * E2E-скелет: приложение поднимается, воркеры очередей не падают
 * без Redis, защищённые роуты отвечают 401, /api/metrics отдаёт
 * Prometheus-формат (I-004 + I-001 + I-002 + I-007).
 *
 * PrismaService замокан (настоящий поднял бы соединение к PostgreSQL
 * в onModuleInit — для «скелетных» e2e это не нужно). Полные
 * интеграционные тесты с test-БД — следующий шаг I-004:
 *   docker compose -f docker/docker-compose.dev.yml up -d postgres
 *   DATABASE_URL=... npm --workspace apps/backend run test:e2e
 *
 * Полный flow из дорожной карты (регистрация → отметка → баллы →
 * level up → заказ) добавлять сюда же по мере готовности.
 */
import { Test } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/infrastructure/persistence/prisma/prisma.service";

describe("App (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Env-заглушки выставляет test/setup-env.ts (setupFiles).
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Prisma не подключается к БД в e2e-скелете.
      .overrideProvider(PrismaService)
      .useValue({ $connect: () => undefined, $disconnect: () => undefined })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("защищённый роут без JWT → 401", () => {
    return request(app.getHttpServer()).get("/api/user/me").expect(401);
  });

  it("GET /api/metrics → 200 + Prometheus text format", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/metrics")
      .expect(200);
    expect(res.text).toContain("http_requests_total");
    expect(res.text).toContain("node_process_cpu");
  });

  it("несуществующий роут → 404", () => {
    return request(app.getHttpServer()).get("/api/no-such-route").expect(404);
  });
});
