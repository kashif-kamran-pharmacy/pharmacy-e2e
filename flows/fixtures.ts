import { test as base, type Browser, type Page } from "@playwright/test";
import { personas, type Persona } from "../seed/personas";
import { logIn } from "../shared/web/login";
import { localStack } from "../shared/web/browser";
import { local, ports } from "../shared/stack";

// One browser context per persona, so each keeps its own login, side by side like two people at two desks.
const signedIn =
  (persona: Persona) =>
  async (
    { browser }: { browser: Browser },
    use: (page: Page) => Promise<void>,
  ) => {
    const context = await browser.newContext({ baseURL: local(ports.web) });
    await localStack(context);
    const page = await context.newPage();
    // Announcements (UC-00001 publishes some) pop up over the page after sign-in; close them whenever they show.
    await page.addLocatorHandler(
      page.locator("div.fixed.inset-0").getByRole("button", { name: "Close" }),
      (close) => close.click(),
    );
    await logIn(page, persona);
    await use(page);
    await context.close();
  };

export const test = base.extend<{ pharmacy: Page; prescriber: Page }>({
  pharmacy: signedIn(personas.pharmacyAdmin),
  prescriber: signedIn(personas.prescriber),
});
export { expect } from "@playwright/test";
