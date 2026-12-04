import { randomUUID } from "node:crypto";
import { test, expect, data, errorCode } from "../fixtures";
import { newPatient } from "../../../data/patient";

const create = (key: string) => ({ "Idempotency-Key": key });

test.describe("Patients", () => {
  test("an EMR creates a patient, finds it, reads it and updates it", async ({ emr }) => {
    const patient = newPatient();
    const { id } = await data<{ id: string }>(await emr.post("/v1/patients", { data: patient, headers: create(randomUUID()) }), 201);

    const found = await data<{ id: string }[]>(await emr.get(`/v1/patients?search=${patient.name.last}`));
    expect(found.map((p) => p.id)).toEqual([id]);

    expect(await data(await emr.get(`/v1/patients/${id}`))).toMatchObject({ id, name: patient.name, dateOfBirth: patient.dateOfBirth });

    await data(await emr.patch(`/v1/patients/${id}`, { data: { allergies: "Penicillin" } }));
    expect(await data(await emr.get(`/v1/patients/${id}`))).toMatchObject({ allergies: "Penicillin", name: patient.name });
  });

  test("a retried create returns the same patient instead of a duplicate", async ({ emr }) => {
    const patient = newPatient();
    const key = randomUUID();
    const first = await data<{ id: string }>(await emr.post("/v1/patients", { data: patient, headers: create(key) }), 201);
    const retry = await data<{ id: string }>(await emr.post("/v1/patients", { data: patient, headers: create(key) }), 201);

    expect(retry.id).toBe(first.id);
    expect(await data<unknown[]>(await emr.get(`/v1/patients?search=${patient.name.last}`))).toHaveLength(1);
  });

  test("an Idempotency-Key reused for a different patient is refused", async ({ emr }) => {
    const key = randomUUID();
    await data(await emr.post("/v1/patients", { data: newPatient(), headers: create(key) }), 201);
    expect(await errorCode(await emr.post("/v1/patients", { data: newPatient(), headers: create(key) }), 422)).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  test("a create without an Idempotency-Key is refused", async ({ emr }) => {
    expect(await errorCode(await emr.post("/v1/patients", { data: newPatient() }), 400)).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  test("invalid patient details are refused with what is wrong", async ({ emr }) => {
    const res = await emr.post("/v1/patients", {
      data: { ...newPatient(), dateOfBirth: "21/03/1984", ssn: "123-45-6789" },
      headers: create(randomUUID()),
    });
    expect(await errorCode(res, 400)).toBe("VALIDATION_FAILED");
  });

  test("an unknown patient is not found", async ({ emr }) => {
    expect(await errorCode(await emr.get(`/v1/patients/${randomUUID()}`), 404)).toBe("NOT_FOUND");
  });
});
