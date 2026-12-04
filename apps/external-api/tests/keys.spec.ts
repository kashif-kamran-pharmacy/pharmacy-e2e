import { test, expect, data, emrWith, errorCode, newKey } from "../fixtures";
import { keyAction } from "../steps/portal";

test.describe("API keys", () => {
  test("a key identifies its practice and prescriber, and never the secret", async ({ emr, partner }) => {
    const me = await data<Record<string, unknown>>(await emr.get("/v1/me"));
    expect(me).toMatchObject({ businessId: partner.clinic.businessId, prescriberProfileId: partner.clinic.prescriberProfileId });
    expect(JSON.stringify(me)).not.toContain("plk_");
  });

  test("calls without a valid key are refused", async () => {
    const anonymous = await emrWith("");
    expect(await errorCode(await anonymous.get("/v1/me"), 401)).toBe("UNAUTHORIZED");
    const forged = await emrWith("plk_notARealKey000000000000000000");
    expect(await errorCode(await forged.get("/v1/me"), 401)).toBe("UNAUTHORIZED");
  });

  test("a key only reaches what its scopes allow", async ({ partner }) => {
    const readOnly = await emrWith((await newKey(partner, ["medications:read"])).rawKey);
    await data(await readOnly.get("/v1/medications"));
    await data(await readOnly.get("/v1/pharmacy-locations"));
    expect(await errorCode(await readOnly.get("/v1/patients"), 403)).toBe("FORBIDDEN");
    expect(await errorCode(await readOnly.post("/v1/orders", { data: {}, headers: { "Idempotency-Key": "x" } }), 403)).toBe("FORBIDDEN");
  });

  test("a suspended key stops working until the clinic reactivates it", async ({ partner }) => {
    const key = await newKey(partner);
    const emr = await emrWith(key.rawKey);
    await data(await emr.get("/v1/me"));

    await keyAction(partner.clinic, key.id, "suspend");
    await errorCode(await emr.get("/v1/me"), 401);

    await keyAction(partner.clinic, key.id, "reactivate");
    await data(await emr.get("/v1/me"));
  });

  test("a revoked key never works again", async ({ partner }) => {
    const key = await newKey(partner);
    const emr = await emrWith(key.rawKey);
    await keyAction(partner.clinic, key.id, "revoke");
    await errorCode(await emr.get("/v1/me"), 401);
  });

  test("the clinic sees every call its key made, failures included", async ({ partner }) => {
    const key = await newKey(partner);
    const emr = await emrWith(key.rawKey);
    await data(await emr.get("/v1/me"));
    await errorCode(await emr.get("/v1/patients/not-a-uuid"), 400);

    await expect
      .poll(async () => {
        const calls = await data<{ path: string; statusCode: number }[]>(await partner.clinic.api.get(`/api-access/calls?apiKeyId=${key.id}`));
        return calls.map((c) => `${c.statusCode} ${c.path}`).sort();
      })
      .toEqual(["200 /v1/me", "400 /v1/patients/not-a-uuid"]);
  });
});
