import { test, expect } from "../fixtures";
import { unique } from "../../data/random";
import { localStack } from "../../shared/web/browser";
import { local, ports } from "../../shared/stack";
import { allowApiKeys, expectOrder } from "../../apps/pharmacy-web/steps/api-access";
import { createApiKey, expectApiCalls, signFromLink } from "../../apps/prescriber-web/steps/api-keys";
import { createMedication, pharmacyAdmin } from "../../apps/external-api/steps/portal";
import { emrWith } from "../../apps/external-api/fixtures";
import { placeOrder, signingLink } from "../../apps/external-api/steps/emr";

test.describe("UC-00002 A clinic's EMR places an order and the prescriber signs it from a link", () => {
  test("EMR order reaches the pharmacy signed", async ({ pharmacy, prescriber, browser }) => {
    const business = "Johnson Medical Clinic";
    const label = unique("E2E Athena");
    let key = "";
    let medicationId = "";
    let orderNumber = "";
    let link = "";

    await test.step("pharmacy admin lets the clinic have API keys", async () => {
      await allowApiKeys(pharmacy, business);
      medicationId = (await createMedication((await pharmacyAdmin()).api, unique("E2E Flow Cream"))).id;
    });
    await test.step("clinic admin creates a key for their EMR and copies it", async () => {
      key = await createApiKey(prescriber, label);
    });
    await test.step("the EMR creates the patient and places the order", async () => {
      const emr = await emrWith(key);
      orderNumber = await placeOrder(emr, medicationId);
      link = await signingLink(emr, orderNumber);
      expect(link.startsWith(local(ports.web))).toBe(true);
    });
    await test.step("the prescriber opens the link, signs and sends it to the pharmacy", async () => {
      const context = await browser.newContext();
      await localStack(context);
      await signFromLink(await context.newPage(), link);
      await context.close();
    });
    await test.step("pharmacy sees the order in Orders", () => expectOrder(pharmacy, orderNumber));
    await test.step("clinic admin sees the EMR's calls under Usage", () => expectApiCalls(prescriber, ["/v1/orders"]));
  });
});
