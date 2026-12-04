// Unit tests for the app's pure logic (app/**/*.test.ts), run with `npm test`.
// Kept apart from vite.config.ts so the React Router plugin isn't loaded.
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { include: ["app/**/*.test.ts"] },
});
