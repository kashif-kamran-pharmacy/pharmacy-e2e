import { test, expect } from "../fixtures";
import { unique } from "../../data/random";
import { allowApiKeys } from "../../apps/pharmacy-web/steps/api-access";
import { createApiKey, revokeKey, setKeyPaused } from "../../apps/prescriber-web/steps/api-keys";
import { emrWith } from "../../apps/external-api/fixtures";

test.describe("UC-00003 A clinic pauses, resumes and revokes its EMR's key", () => {
  test("the EMR is locked out while paused and for good once revoked", async ({ pharmacy, prescriber }) => {
    const label = unique("E2E Paused EMR");
    let emr: Awaited<ReturnType<typeof emrWith>>;
    const emrStatus = async () => (await emr.get("/v1/me")).status();

    await test.step("pharmacy admin lets the clinic have API keys", () => allowApiKeys(pharmacy, "Johnson Medical Clinic"));
    await test.step("clinic admin creates a key and the EMR connects", async () => {
      emr = await emrWith(await createApiKey(prescriber, label));
      expect(await emrStatus()).toBe(200);
    });
    await test.step("clinic admin pauses the key and the EMR is refused", async () => {
      await setKeyPaused(prescriber, label, true);
      expect(await emrStatus()).toBe(401);
    });
    await test.step("clinic admin resumes the key and the EMR works again", async () => {
      await setKeyPaused(prescriber, label, false);
      expect(await emrStatus()).toBe(200);
    });
    await test.step("clinic admin revokes the key and the EMR is refused for good", async () => {
      await revokeKey(prescriber, label);
      expect(await emrStatus()).toBe(401);
    });
  });
});
