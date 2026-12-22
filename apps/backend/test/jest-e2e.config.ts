/**
 * E2E-конфиг Jest (I-004): тесты поднятия приложения (test/*.e2e-spec.ts).
 */
import type { Config } from "jest";

const config: Config = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: ".",
  testRegex: ".\\.e2e-spec\\.ts$",
  transform: {
    "^.+\\.(t|j)s$": ["ts-jest", { tsconfig: "<rootDir>/../tsconfig.json" }],
  },
  // @nestjs/cqrs раздаётся ESM-билдом — прогоняем его через ts-jest.
  transformIgnorePatterns: [
    "/node_modules/(?!(.pnp|@nestjs/cqrs|@nestjs/swagger|bullmq)/)",
  ],
  // Env-заглушки — ДО импорта AppModule (validation в forRoot()).
  setupFiles: ["<rootDir>/setup-env.ts"],
  testEnvironment: "node",
};

export default config;
