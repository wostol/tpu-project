/**
 * Env-заглушки для e2e-тестов (запускаются ДО импорта AppModule —
 * @nestjs/config валидирует переменные в момент forRoot()).
 *
 * Настоящие интеграционные тесты с test-БД подставляют реальные
 * DATABASE_URL и секреты снаружи (CI, см. .github/workflows/ci.yml).
 */
process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET ??= "e2e-access-secret-000000000000000000";
process.env.JWT_REFRESH_SECRET ??= "e2e-refresh-secret-00000000000000000";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.CORS_ORIGIN ??= "http://localhost:5173";
process.env.REDIS_URL ??= "";
