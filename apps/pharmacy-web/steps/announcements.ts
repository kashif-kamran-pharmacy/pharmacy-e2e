import { expect, type Page } from "@playwright/test";

export interface Announcement {
  title: string;
  summary: string;
}

// Publishes to all clinics for the default 7 days, also shown as a login popup.
export async function publishAnnouncement(page: Page, a: Announcement) {
  await page.goto("/announcements?tab=manage");
  await page.getByRole("button", { name: "New announcement" }).click();
  await page.locator("#ann-title").fill(a.title);
  await page.locator("#ann-summary").fill(a.summary);
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Announcement published")).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(a.title) })).toContainText("Active");
}
