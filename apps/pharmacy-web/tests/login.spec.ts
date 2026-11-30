import { test, expect } from "../../../shared/web/browser";
import { personas } from "../../../seed/personas";
import { logIn } from "../../../shared/web/login";

test.use({ storageState: { cookies: [], origins: [] } }); // starts logged out, unlike the other tests

test("pharmacy admin logs in and reaches the dashboard", async ({ page }) => {
  await logIn(page, personas.pharmacyAdmin);
  await expect(page.getByText("Pharmacy Admin").first()).toBeVisible();
});
