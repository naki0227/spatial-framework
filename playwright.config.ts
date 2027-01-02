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
  webServer: [
    ...Object.entries({
      "box-carry": 4173,
      "box-guide": 4174,
      "room-layout": 4175,
      "room-makeover": 4177,
      "dust-game": 4178,
    }).map(([name, port]) => ({
      command: `npx vite preview examples/${name} --port ${port} --strictPort`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
    })),
    // 公開するページ。GitHub Pagesと同じく、下の階層に置いて試す
    {
      command:
        "npx vite preview site --outDir ../dist-site --base /spatial-framework/ --port 4176 --strictPort",
      url: "http://localhost:4176/spatial-framework/",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
