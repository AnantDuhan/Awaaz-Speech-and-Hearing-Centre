import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    migrate: "src/scripts/migrate.ts",
    seed: "src/scripts/seed.ts",
  },
  format: ["esm"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // Our own code is bundled, including the report tool's audiometry module from
  // the website (../src/lib/audiometry.ts). npm packages stay as imports.
  skipNodeModulesBundle: true,
});
