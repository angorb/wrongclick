import { defineConfig, devices } from "@playwright/test";

// Not the default port of scripts/serve.js, so a server you started by hand can keep running.
const PORT = 4322;

export default defineConfig({
  testDir: "test/browser",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    // The test server is also the proxy, so every *.test host name reaches it.
    proxy: { server: `http://localhost:${PORT}` },
    baseURL: "http://erp.test",
  },
  webServer: {
    command: "node scripts/serve.js",
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
  },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
});
