import { test as setup } from "../../../shared/web/browser";
import { personas } from "../../../seed/personas";
import { logIn } from "../../../shared/web/login";
import { pharmacySession } from "./session";

setup("log in as pharmacy admin", async ({ page }) => {
  await logIn(page, personas.pharmacyAdmin);
  await page.context().storageState({ path: pharmacySession });
});
