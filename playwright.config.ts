import { defineConfig } from "@playwright/test";

const executablePath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1000, height: 700 },
    launchOptions: {
      args: ["--enable-unsafe-swiftshader"],
      ...(executablePath ? { executablePath } : {}),
    },
  },
  webServer: {
    command: "npx vite preview examples/box-carry --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
