/**
 * Jest-конфигурация бэкенда (I-004, ТЗ SR.03.00).
 *
 * Два вида тестов:
 *   unit (*.spec.ts рядом с исходниками) — ts-jest, без Nest- DI
 *   e2e  (test/*.e2e-spec.ts)            — supertest + Test.createTestingModule
 *
 * Запуск:
 *   npm --workspace apps/backend run test:unit   — все *.spec.ts
 *   npm --workspace apps/backend run test:e2e    — поднятие AppModule
 *   npm --workspace apps/backend run test:cov    — покрытие (цель ≥80%)
 */
import type { Config } from "jest";

const config: Config = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: ".",
  testRegex: ".*\\.spec\\.ts$",
  transform: {
    "^.+\\.(t|j)s$": [
      "ts-jest",
      {
        tsconfig: "<rootDir>/tsconfig.json",
        isolatedModules: true,
      },
    ],
  },
  collectCoverageFrom: ["src/**/*.(t|j)s"],
  coverageDirectory: "./coverage",
  coverageThreshold: {
    global: {
      // ТЗ SR.03.00: покрытие ≥80%. Пока планка консервативная,
      // поднимается по мере добавления тестов.
      statements: 20,
      branches: 10,
      functions: 15,
      lines: 20,
    },
  },
  testEnvironment: "node",
  moduleNameMapper: {
    "^src/(.*)$": "<rootDir>/src/$1",
  },
};

export default config;
