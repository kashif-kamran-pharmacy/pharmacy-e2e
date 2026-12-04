import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";
import { newPatient } from "../../../data/patient";
import { data } from "../fixtures";

// What an EMR does to send one prescription: patient, locations, form, order.
export async function placeOrder(emr: APIRequestContext, medicationId: string) {
  const patient = await data<{ id: string }>(await emr.post("/v1/patients", { data: newPatient(), headers: { "Idempotency-Key": randomUUID() } }), 201);
  const [pharmacyLocation] = await data<{ id: string }[]>(await emr.get("/v1/pharmacy-locations"));
  const [practiceLocation] = await data<{ id: string }[]>(await emr.get("/v1/practice-locations"));
  const { version } = await data<{ version: string }>(await emr.get(`/v1/medications/${medicationId}/schema`));
  const order = await data<{ orderNumber: string; status: string }>(
    await emr.post("/v1/orders", {
      data: {
        patientId: patient.id,
        medicationId,
        pharmacyLocationId: pharmacyLocation.id,
        practiceLocationId: practiceLocation.id,
        formVersion: version,
        answers: {},
      },
      headers: { "Idempotency-Key": randomUUID() },
    }),
    201,
  );
  expect(order.status).toBe("queued_for_signature");
  return order.orderNumber;
}

export async function signingLink(emr: APIRequestContext, orderNumber: string) {
  return (await data<{ signingUrl: string }>(await emr.post(`/v1/orders/${orderNumber}/signing-link`), 201)).signingUrl;
}
