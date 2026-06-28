import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  splitting: false,
  outDir: "dist",
  clean: true,
  format: ["cjs", "esm"],
  dts: true,
  target: "node18",
  sourcemap: true,
});
