import { defineConfig } from "@playwright/test";

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) throw new Error("Configurá E2E_DATABASE_URL con una base de pruebas migrada y con el catálogo cargado.");

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    env: { DATABASE_URL: databaseUrl, GEMINI_API_KEY: "" },
  },
});
