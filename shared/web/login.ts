import { expect, type Page } from "@playwright/test";
import type { Persona } from "../../seed/personas";

// Every role signs in on the same page; the tenant comes from the hostname (localhost: "dev").
export async function logIn(page: Page, persona: Persona) {
  await page.goto("/auth/signin");
  await page.locator("#email").fill(persona.email);
  await page.locator("#password").fill(persona.password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}
