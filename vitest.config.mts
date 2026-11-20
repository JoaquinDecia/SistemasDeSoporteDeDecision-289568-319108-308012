import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Los de integración necesitan PostgreSQL: se corren con `npm run test:int`.
    exclude: ["src/**/*.int.test.ts"],
  },
});
