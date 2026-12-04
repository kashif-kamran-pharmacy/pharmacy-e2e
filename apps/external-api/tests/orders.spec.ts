import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import { test, expect, data, errorCode, type Partner } from "../fixtures";
import { newPatient } from "../../../data/patient";

const SIGNATURE = {
  // A 1x1 PNG: the API checks the format, the prescriber's real signature comes from the signing page.
  signatureImage: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  attested: true,
};

async function orderFor(emr: APIRequestContext, partner: Partner) {
  const patient = await data<{ id: string }>(await emr.post("/v1/patients", { data: newPatient(), headers: { "Idempotency-Key": randomUUID() } }), 201);
  return {
    patientId: patient.id,
    medicationId: partner.medicationId,
    pharmacyLocationId: partner.pharmacyLocationId,
    practiceLocationId: partner.practiceLocationId,
    answers: {},
    notes: "Placed by the E2E EMR",
  };
}

const place = (emr: APIRequestContext, order: object, key = randomUUID()) => emr.post("/v1/orders", { data: order, headers: { "Idempotency-Key": key } });

test.describe("Orders", () => {
  test("an order waits for the prescriber's signature", async ({ emr, partner }) => {
    const created = await data<{ orderNumber: string; status: string }>(await place(emr, await orderFor(emr, partner)), 201);
    expect(created.orderNumber).toMatch(/^RX\d+/);
    expect(created.status).toBe("queued_for_signature");
  });

  test("a retried order is placed once", async ({ emr, partner }) => {
    const order = await orderFor(emr, partner);
    const key = randomUUID();
    const first = await data<{ orderNumber: string }>(await place(emr, order, key), 201);
    const retry = await data<{ orderNumber: string }>(await place(emr, order, key), 201);
    expect(retry.orderNumber).toBe(first.orderNumber);
  });

  test("an order built against an old form is refused", async ({ emr, partner }) => {
    const order = { ...(await orderFor(emr, partner)), formVersion: "outdated" };
    expect(await errorCode(await place(emr, order), 409)).toBe("FORM_CHANGED");
  });

  test("an order for a patient outside the practice is refused", async ({ emr, partner }) => {
    const order = { ...(await orderFor(emr, partner)), patientId: randomUUID() };
    expect((await place(emr, order)).status()).toBe(404);
  });

  test("the prescriber gets a one-hour signing link on the portal", async ({ emr, partner }) => {
    const { orderNumber } = await data<{ orderNumber: string }>(await place(emr, await orderFor(emr, partner)), 201);
    const link = await data<{ signingUrl: string; expiresAt: string }>(await emr.post(`/v1/orders/${orderNumber}/signing-link`), 201);

    expect(link.signingUrl).toMatch(/^http:\/\/localhost:3002\/sign\//);
    const minutes = (Date.parse(link.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(55);
    expect(minutes).toBeLessThanOrEqual(60);
  });

  test("a signed order leaves the queue and can't be signed twice", async ({ emr, partner }) => {
    const { orderNumber } = await data<{ orderNumber: string }>(await place(emr, await orderFor(emr, partner)), 201);

    const signed = await data<{ status: string; signedAt: string }>(await emr.post(`/v1/orders/${orderNumber}/sign`, { data: SIGNATURE }));
    expect(signed.status).not.toBe("queued_for_signature");
    expect(signed.signedAt).toBeTruthy();

    expect((await emr.post(`/v1/orders/${orderNumber}/sign`, { data: SIGNATURE })).status()).toBe(409);
  });

  test("an order number from elsewhere is not found", async ({ emr }) => {
    expect(await errorCode(await emr.post("/v1/orders/RX999999/signing-link"), 404)).toBe("NOT_FOUND");
  });
});
