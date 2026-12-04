import { id } from "./random";

export interface NewPatient {
  name: { first: string; last: string };
  dateOfBirth: string;
  gender: "female" | "male";
  contact?: { email?: string; phone?: string };
}

// A unique last name makes the patient easy to find with ?search= in a database kept between runs.
export const newPatient = (): NewPatient => ({
  name: { first: "Avery", last: `E2e${id(8)}` },
  dateOfBirth: "1984-03-21",
  gender: "female",
  contact: { email: `avery.${id(6)}@example.com` },
});
