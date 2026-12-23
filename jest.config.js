module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",

  roots: ["<rootDir>/tests"],

  testMatch: ["**/*.test.ts"],

  setupFiles: ["<rootDir>/tests/setup-env.ts"],

  setupFilesAfterEnv: ["<rootDir>/tests/setup.ts"],

  clearMocks: true,

  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/server.ts",
    "!src/workers/**"
  ]
};
