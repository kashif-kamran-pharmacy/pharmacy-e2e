// Reads flows/usecases.json and refuses to run when an entry is wrong or a flow file is not registered.
import fs from "node:fs";
import path from "node:path";

export const usecasesDir = path.join(__dirname, "usecases");
const registryPath = path.join(__dirname, "usecases.json");
const apps = ["pharmacy-web", "prescriber-web", "external-api"];
const codePattern = /^UC-\d{5}$/;
const filePattern = /^uc-(\d{5})\.[a-z0-9]+(?:-[a-z0-9]+)*\.spec\.ts$/;

export interface UseCase {
  code: string;
  name: string;
  description: string;
  apps: string[];
  file: string;
}

const filled = (v: unknown) => typeof v === "string" && v.trim() !== "";

function entryErrors(e: UseCase, i: number) {
  const label = `usecases.json[${i}]${e?.code ? ` (${e.code})` : ""}`;
  const errors: string[] = [];
  if (!codePattern.test(e.code)) errors.push(`${label}: code must look like UC-00001`);
  if (!filled(e.name)) errors.push(`${label}: name is required`);
  if (!filled(e.description)) errors.push(`${label}: description is required`);
  if (!Array.isArray(e.apps) || !e.apps.length || !e.apps.every((a) => apps.includes(a))) errors.push(`${label}: apps must list some of ${apps.join(", ")}`);
  const match = filePattern.exec(e.file ?? "");
  if (!match) errors.push(`${label}: file must look like uc-00001.<kebab-name>.spec.ts`);
  else if (`UC-${match[1]}` !== e.code) errors.push(`${label}: file number does not match code`);
  else if (!fs.existsSync(path.join(usecasesDir, e.file))) errors.push(`${label}: flows/usecases/${e.file} does not exist`);
  return errors;
}

const duplicates = (list: UseCase[], key: "code" | "file") =>
  list.map((e) => e[key]).filter((v, i, all) => all.indexOf(v) !== i).map((v) => `usecases.json: duplicate ${key} ${v}`);

export function loadUseCases(): UseCase[] {
  const list: UseCase[] = JSON.parse(fs.readFileSync(registryPath, "utf8"));
  const registered = new Set(list.map((e) => e.file));
  const unregistered = fs.readdirSync(usecasesDir).filter((f) => f.endsWith(".spec.ts") && !registered.has(f)).map((f) => `flows/usecases/${f} is not registered in usecases.json`);
  const errors = [...list.flatMap(entryErrors), ...duplicates(list, "code"), ...duplicates(list, "file"), ...unregistered];
  if (errors.length) throw new Error(`Use case registry is invalid:\n  ${errors.join("\n  ")}`);
  return list;
}
