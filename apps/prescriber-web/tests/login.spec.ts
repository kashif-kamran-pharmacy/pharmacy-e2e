import { test, expect } from "../../../shared/web/browser";
import { personas } from "../../../seed/personas";
import { logIn } from "../../../shared/web/login";

test("prescriber logs in to their practice", async ({ page }) => {
  await logIn(page, personas.prescriber);
  await expect(page.getByText("Johnson Medical Clinic").first()).toBeVisible();
});
