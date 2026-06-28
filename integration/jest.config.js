import { createDefaultPreset } from "ts-jest";
const tsJestTransformCfg = createDefaultPreset().transform;

/** @type {import("jest").Config} **/
export default {
  testEnvironment: "node",
  rootDir: ".",
  testMatch: ["**/*.integration.test.ts"],
  transform: { ...tsJestTransformCfg },
  testTimeout: 30000,
  maxWorkers: 1,
  forceExit: true,
};
