import { defineConfig, devices } from "@playwright/test";
import { pharmacySession } from "./apps/pharmacy-web/setup/session";
import { local, ports } from "./shared/stack";

// Installed Google Chrome by default: Playwright's bundled Chromium crashes on some Linux distros. PW_CHANNEL= (empty) uses the bundled one.
const channel = process.env.PW_CHANNEL ?? "chrome";
const browser = { ...devices["Desktop Chrome"], ...(channel && { channel }) };
const web = { ...browser, baseURL: local(ports.web) };

export default defineConfig({
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "reports/html", open: "never" }],
    ["json", { outputFile: "reports/results.json" }],
  ],
  outputDir: "reports/artifacts",
  use: {
    trace: "retain-on-failure",
    actionTimeout: 20_000,
    screenshot: "only-on-failure",
    launchOptions: { slowMo: Number(process.env.SLOWMO || 0) },
  },
  projects: [
    // Logs the pharmacy admin in once per run; pharmacy-web tests start from that session.
    { name: "pharmacy-session", testDir: "apps/pharmacy-web/setup", testMatch: "session.setup.ts", use: web },
    { name: "pharmacy-web", testDir: "apps/pharmacy-web/tests", dependencies: ["pharmacy-session"], use: { ...web, storageState: pharmacySession } },
    { name: "prescriber-web", testDir: "apps/prescriber-web/tests", use: web },
    // No browser: an EMR calling the partner API over HTTP.
    { name: "external-api", testDir: "apps/external-api/tests", use: { baseURL: local(ports.partnerApi) } },
    // Registered in flows/usecases.json; run.ts picks the files.
    { name: "usecases", testDir: "flows/usecases", timeout: 120_000, use: browser },
  ],
});
