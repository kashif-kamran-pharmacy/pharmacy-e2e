import fs from "node:fs";
import path from "node:path";
import { expect, request, type APIRequestContext } from "@playwright/test";
import { personas, type Persona } from "../../../seed/personas";
import { local, ports, tenant } from "../../../shared/stack";

// The portal backend as the pharmacy and the clinic use it, for setup a test isn't about.
export interface PortalSession {
  api: APIRequestContext;
  businessId: string;
  prescriberProfileId: string;
}

interface AvailableRole {
  roleId: string;
  roleName: string;
  businesses: { businessId: string }[];
}

async function freshSession(persona: Persona, roleName?: string) {
  const backend = await request.newContext({ baseURL: local(ports.backend) });
  const login = await backend.post("/auth/login", { data: { email: persona.email, password: persona.password, tenantId: tenant } });
  expect(login.ok(), await login.text()).toBe(true);
  const { access_token, user } = (await login.json()) as { access_token: string; user: { availableRoles: AvailableRole[] } };
  const { availableRoles } = user;
  const role = roleName ? availableRoles.find((r) => r.roleName === roleName)! : availableRoles[0];

  const switchTo = async (roleId: string) => {
    const res = await backend.post("/auth/switch-role", { data: { roleId }, headers: { Authorization: `Bearer ${access_token}` } });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()) as { access_token: string; user: { prescriberProfileId: string | null } };
  };
  // The session has one active role, so the prescriber lookup goes first and the role the caller wants last.
  // Switching also picks the business, so business-scoped permissions (api-keys:manage) apply.
  const prescriberRole = availableRoles.find((r) => r.roleName === "prescriber");
  const prescriberProfileId = prescriberRole ? ((await switchTo(prescriberRole.roleId)).user.prescriberProfileId ?? "") : "";
  const token = roleName ? (await switchTo(role.roleId)).access_token : access_token;
  await backend.dispose();
  return { token, businessId: role.businesses[0]?.businessId ?? "", prescriberProfileId };
}

// The portal allows 20 sign-ins per 5 minutes and Playwright restarts the worker after a failure,
// so sessions are kept on disk for a few minutes instead of signing in for every worker.
const cacheFile = path.join(__dirname, "..", "..", "..", ".state", "external-api-sessions.json");
const CACHE_MS = 10 * 60_000;
type Cached = Awaited<ReturnType<typeof freshSession>> & { at: number };

async function signIn(persona: Persona, roleName?: string): Promise<PortalSession> {
  const cache = (fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {}) as Record<string, Cached>;
  const name = `${persona.email}:${roleName ?? ""}`;
  // A browser sign-in as the same person can end this session, so check it still works.
  const stillValid = async (c: Cached) => {
    const probe = await request.newContext({ baseURL: local(ports.backend), extraHTTPHeaders: { Authorization: `Bearer ${c.token}` } });
    const valid = (await probe.get("/auth/sessions")).ok();
    await probe.dispose();
    return valid;
  };
  if (!cache[name] || Date.now() - cache[name].at > CACHE_MS || !(await stillValid(cache[name]))) {
    cache[name] = { ...(await freshSession(persona, roleName)), at: Date.now() };
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(cache));
  }
  const { token, businessId, prescriberProfileId } = cache[name];
  const api = await request.newContext({ baseURL: local(ports.backend), extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
  return { api, businessId, prescriberProfileId };
}

export const pharmacyAdmin = () => signIn(personas.pharmacyAdmin);
// One account: business_admin for Johnson Medical Clinic, and the prescriber its keys act as.
export const clinicAdmin = (): Promise<PortalSession> => signIn(personas.prescriber, "business_admin");

async function ok<T>(res: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  expect(res.ok(), `${res.url()} → ${res.status()} ${await res.text()}`).toBe(true);
  return ((await res.json()) as { data: T }).data;
}

export async function setApiAllowance(pharmacy: APIRequestContext, businessId: string, allowance: number) {
  await ok(await pharmacy.put(`/api-access/businesses/${businessId}/allowance`, { data: { allowance } }));
}

export async function createMedication(pharmacy: APIRequestContext, name: string) {
  return ok<{ id: string }>(await pharmacy.post("/medications", { data: { name, category: "human" } }));
}

export async function setMedicationActive(pharmacy: APIRequestContext, id: string, isActive: boolean) {
  await ok(await pharmacy.patch(`/medications/${id}`, { data: { isActive } }));
}

export const ALL_SCOPES = ["patients:read", "patients:write", "medications:read", "orders:read", "orders:write", "orders:sign"];

export async function createKey(clinic: PortalSession, label: string, scopes = ALL_SCOPES) {
  const { apiKey, rawKey } = await ok<{ apiKey: { id: string }; rawKey: string }>(
    await clinic.api.post("/api-access/keys", { data: { prescriberProfileId: clinic.prescriberProfileId, label, scopes } }),
  );
  return { id: apiKey.id, rawKey };
}

export async function keyAction(clinic: PortalSession, id: string, action: "suspend" | "reactivate" | "revoke") {
  await ok(await clinic.api.post(`/api-access/keys/${id}/${action}`));
}
