import { expect, type Page } from "@playwright/test";
import type { Persona } from "../../seed/personas";

// Every role signs in on the same page; the tenant comes from the hostname (localhost: "dev").
export async function logIn(page: Page, persona: Persona) {
  await page.goto("/auth/signin");
  // On a cold server the form can re-render after the first fill and clear it, so fill until it sticks.
  await expect(async () => {
    await page.locator("#email").fill(persona.email);
    await page.locator("#password").fill(persona.password);
    await expect(page.locator("#email")).toHaveValue(persona.email, { timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}
