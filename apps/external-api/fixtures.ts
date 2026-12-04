import { test as base, expect, request, type APIRequestContext, type APIResponse } from "@playwright/test";
import { unique } from "../../data/random";
import { local, ports } from "../../shared/stack";
import { clinicAdmin, createKey, createMedication, keyAction, pharmacyAdmin, setApiAllowance, type PortalSession } from "./steps/portal";

// What an EMR has once the clinic gave it a key: the ids every order needs.
export interface Partner {
  clinic: PortalSession;
  pharmacy: APIRequestContext;
  medicationId: string;
  pharmacyLocationId: string;
  practiceLocationId: string;
}

// An EMR calling the partner API with one key.
export async function emrWith(rawKey: string) {
  return request.newContext({ baseURL: local(ports.partnerApi), extraHTTPHeaders: { Authorization: `Bearer ${rawKey}` } });
}

export async function data<T>(res: APIResponse, status = 200): Promise<T> {
  expect(res.status(), await res.text()).toBe(status);
  return ((await res.json()) as { data: T }).data;
}

export async function errorCode(res: APIResponse, status: number): Promise<string> {
  expect(res.status(), await res.text()).toBe(status);
  const body = (await res.json()) as { success: boolean; error: { code: string } };
  expect(body.success).toBe(false);
  return body.error.code;
}

// Keys revoked at the end, so runs on the kept database never hit the allowance.
const createdKeys: string[] = [];

export const test = base.extend<{ emr: APIRequestContext }, { partner: Partner; fullKey: string }>({
  partner: [
    async ({}, use) => {
      const pharmacy = await pharmacyAdmin();
      const clinic = await clinicAdmin();
      await setApiAllowance(pharmacy.api, clinic.businessId, 50);
      const medication = await createMedication(pharmacy.api, unique("E2E API Cream"));
      const probe = await createKey(clinic, unique("E2E setup"));
      const emr = await emrWith(probe.rawKey);
      const [pharmacyLocation] = await data<{ id: string }[]>(await emr.get("/v1/pharmacy-locations"));
      const [practiceLocation] = await data<{ id: string }[]>(await emr.get("/v1/practice-locations"));
      await keyAction(clinic, probe.id, "revoke");
      await use({
        clinic,
        pharmacy: pharmacy.api,
        medicationId: medication.id,
        pharmacyLocationId: pharmacyLocation.id,
        practiceLocationId: practiceLocation.id,
      });
      for (const id of createdKeys) await keyAction(clinic, id, "revoke").catch(() => undefined);
    },
    { scope: "worker" },
  ],
  fullKey: [
    async ({ partner }, use) => {
      const key = await createKey(partner.clinic, unique("E2E EMR"));
      createdKeys.push(key.id);
      await use(key.rawKey);
    },
    { scope: "worker" },
  ],
  emr: async ({ fullKey }, use) => {
    const emr = await emrWith(fullKey);
    await use(emr);
    await emr.dispose();
  },
});

// A key for one test, tracked for revoke at the end.
export async function newKey(partner: Partner, scopes?: string[]) {
  const key = await createKey(partner.clinic, unique("E2E key"), scopes);
  createdKeys.push(key.id);
  return key;
}

export { expect };
