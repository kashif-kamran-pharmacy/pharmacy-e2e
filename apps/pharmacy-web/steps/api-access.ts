import { expect, type Page } from "@playwright/test";

// API access page: lets a business create keys. Data is kept between runs, so the limit goes to at least 100
// (keys from earlier runs count against it); it must change for Save to be enabled.
export async function allowApiKeys(page: Page, business: string) {
  const listed = page.waitForResponse((r) => r.url().includes("/api-access/businesses") && r.ok());
  await page.goto("/api-access");
  await listed;
  const row = page.getByRole("row", { name: new RegExp(business) });
  if (await row.isVisible()) {
    await row.getByRole("button", { name: "Change limit" }).click();
  } else {
    await page.getByRole("button", { name: "Turn on for a business" }).click();
    await page.getByText("Search active businesses").click();
    await page.getByPlaceholder("Search...").fill(business);
    await page.getByRole("button", { name: business }).click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
  const limit = page.locator("#api-key-allowance");
  const current = Number(await limit.inputValue());
  await limit.fill(String(current >= 100 ? current + 1 : 100));
  await page.getByRole("button", { name: "Save limit" }).click();
  await expect(page.getByRole("row", { name: new RegExp(business) })).toBeVisible();
}

export async function expectOrder(page: Page, orderNumber: string) {
  await page.goto("/orders");
  await expect(page.getByText(orderNumber, { exact: true }).first()).toBeVisible();
}
