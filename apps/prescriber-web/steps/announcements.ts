import { expect, type Page } from "@playwright/test";

export async function expectAnnouncement(page: Page, title: string) {
  await page.goto("/announcements");
  await expect(page.getByRole("row", { name: new RegExp(title) })).toBeVisible();
}
