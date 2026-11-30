// Login identities created by the server's own scripts/seed-users.ts in the "dev" tenant. All are MFA-exempt in E2E.
export interface Persona {
  email: string;
  password: string;
  role: string;
}

export const personas = {
  pharmacyAdmin: { email: "admin@dev.com", password: "Password123!", role: "pharmacy_admin" },
  technician: { email: "tech@dev.com", password: "Password123!", role: "pharmacy_technician" },
  // One account with two roles; one business (Johnson Medical Clinic), so no business picker.
  prescriber: { email: "doctor@clinic.com", password: "Password123!", role: "prescriber" },
} satisfies Record<string, Persona>;
