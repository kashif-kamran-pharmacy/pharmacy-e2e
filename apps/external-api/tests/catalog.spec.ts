import { test, expect, data, errorCode } from "../fixtures";
import { unique } from "../../../data/random";
import { createMedication, setMedicationActive } from "../steps/portal";

test.describe("Locations and medications", () => {
  test("an EMR sees the pharmacy's locations and its own practice's locations", async ({ emr }) => {
    const pharmacy = await data<{ name: string }[]>(await emr.get("/v1/pharmacy-locations"));
    const practice = await data<{ name: string }[]>(await emr.get("/v1/practice-locations"));
    expect(pharmacy.map((l) => l.name)).toContain("Main Location");
    expect(practice.map((l) => l.name)).toContain("Main Office");
  });

  test("an EMR finds a medication and gets the form an order needs", async ({ emr, partner }) => {
    const [found] = await data<{ id: string }[]>(await emr.get(`/v1/medications?pharmacyLocationId=${partner.pharmacyLocationId}&limit=100`)).then((all) =>
      all.filter((m) => m.id === partner.medicationId),
    );
    expect(found).toBeTruthy();

    await data(await emr.get(`/v1/medications/${partner.medicationId}`));
    const form = await data<{ version: string; schema: { type: string } }>(await emr.get(`/v1/medications/${partner.medicationId}/schema`));
    expect(form.version).toBeTruthy();
    expect(form.schema.type).toBe("object");
  });

  test("checking answers says whether an order would pass, and refuses an outdated form", async ({ emr, partner }) => {
    const { version } = await data<{ version: string }>(await emr.get(`/v1/medications/${partner.medicationId}/schema`));
    const ok = await data<{ valid: boolean; errors: unknown[] }>(
      await emr.post(`/v1/medications/${partner.medicationId}/check`, { data: { formVersion: version, answers: {} } }),
    );
    expect(ok).toMatchObject({ valid: true, errors: [] });

    const stale = await emr.post(`/v1/medications/${partner.medicationId}/check`, { data: { formVersion: "stale", answers: {} } });
    expect(await errorCode(stale, 409)).toBe("FORM_CHANGED");
  });

  test("a medication the pharmacy turns off disappears for the EMR", async ({ emr, partner }) => {
    const medication = await createMedication(partner.pharmacy, unique("E2E Retired Gel"));
    await data(await emr.get(`/v1/medications/${medication.id}`));

    await setMedicationActive(partner.pharmacy, medication.id, false);
    expect(await errorCode(await emr.get(`/v1/medications/${medication.id}`), 404)).toBe("NOT_FOUND");
  });
});
