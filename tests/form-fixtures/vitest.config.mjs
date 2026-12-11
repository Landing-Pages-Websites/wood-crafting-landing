// Transport-inert mounted DOM fixtures (JSDOM, NOT a real browser). Run with the
// task-owned tooling (vitest + jsdom are NOT production dependencies):
//   <fixtures-tools>/node_modules/.bin/vitest run --config tests/form-fixtures/vitest.config.mjs
// FIXTURE_CACHE_DIR keeps Vite's cache outside the repo.
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

export default {
  root,
  cacheDir: process.env.FIXTURE_CACHE_DIR || undefined,
  resolve: { alias: { "@": `${root}src` } },
  esbuild: { jsx: "automatic" },
  test: {
    globals: true,
    environment: "jsdom",
    // No `resources: "usable"`: JSDOM never fetches images, scripts, styles or frames.
    environmentOptions: { jsdom: { url: "https://fixture.invalid/" } },
    setupFiles: ["tests/form-fixtures/egress-guard.mjs"],
    include: [process.env.FIXTURE_INCLUDE || "tests/form-fixtures/*.test.mjs"],
    testTimeout: 15000,
  },
};
