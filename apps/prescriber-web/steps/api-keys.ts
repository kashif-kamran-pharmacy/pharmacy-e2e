import { expect, type Page } from "@playwright/test";

// The Usage table below also names the key on each call; the keys table comes first.
const keyRow = (page: Page, label: string) => page.getByRole("row", { name: new RegExp(label) }).first();

// Settings > API keys, as the clinic's business admin. Returns the key, shown only once.
export async function createApiKey(page: Page, label: string) {
  await page.goto("/settings?tab=api-keys");
  await page.getByRole("button", { name: "Create key" }).click();
  await page.locator("#api-key-label").fill(label);
  await page.locator("#api-key-prescriber").selectOption({ index: 1 });
  await page.locator("form").getByRole("button", { name: "Create key" }).click();
  // The table shows each key's short prefix in <code> too; only the full key is this long.
  const key = (await page.locator("code").filter({ hasText: /^plk_\S{24,}$/ }).innerText()).trim();
  expect(key).toMatch(/^plk_/);
  await page.getByRole("button", { name: "I've copied it" }).click();
  await expect(keyRow(page, label)).toContainText("Active");
  return key;
}

export async function setKeyPaused(page: Page, label: string, paused: boolean) {
  await page.goto("/settings?tab=api-keys");
  await keyRow(page, label).getByRole("button", { name: paused ? "Pause" : "Resume" }).click();
  await expect(keyRow(page, label)).toContainText(paused ? "Paused" : "Active");
}

export async function revokeKey(page: Page, label: string) {
  await page.goto("/settings?tab=api-keys");
  await keyRow(page, label).getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("button", { name: "Revoke key" }).click();
  await expect(keyRow(page, label)).toContainText("Revoked");
}

// The usage table under the keys lists each call the EMR made.
export async function expectApiCalls(page: Page, paths: string[]) {
  await page.goto("/settings?tab=api-keys");
  for (const path of paths) await expect(page.getByText(path).first()).toBeVisible();
}

// The signing link needs no login: the prescriber draws, attests and signs.
export async function signFromLink(page: Page, signingUrl: string) {
  await page.goto(signingUrl);
  await expect(page.getByRole("heading", { name: "Prescription waiting for your signature" })).toBeVisible();
  const pad = page.locator("canvas").first();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 20, { steps: 8 });
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByText("I am the prescriber named above and I authorize this prescription.").click();
  await page.getByRole("button", { name: "Sign & send to pharmacy" }).click();
  await expect(page.getByRole("heading", { name: "Signed and sent to the pharmacy" })).toBeVisible();
}
