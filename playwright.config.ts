import { defineConfig, devices } from "@playwright/test";

/** O jogo é para celular: os testes rodam em retrato, com toque, em dois tamanhos de tela. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173/",
    trace: "retain-on-failure",
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    // Tela e toque de iPhone 14 no Chromium (o WebKit não está no cache local).
    { name: "iphone-14", use: { ...devices["iPhone 14"], browserName: "chromium" } },
  ],
  webServer: {
    command: "npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173/",
    reuseExistingServer: true,
  },
});
