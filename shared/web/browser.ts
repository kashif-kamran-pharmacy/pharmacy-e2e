import { test as base, type BrowserContext } from "@playwright/test";

const allowed = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Fail closed: the page may only reach the local stack.
export async function localStack(context: BrowserContext) {
  await context.route(
    (url) => !allowed.has(url.hostname) && url.protocol.startsWith("http"),
    (route) => route.abort("blockedbyclient"),
  );
  // The order and chat notification prompts pop up over the page and cover buttons; this is how "Not now" remembers itself.
  await context.addInitScript(() => localStorage.setItem("notification_prompt_dismissed", "true"));
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await localStack(context);
    await use(context);
  },
});
export { expect, type Page } from "@playwright/test";
