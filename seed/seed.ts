// Migrates and seeds the E2E database with the server's own scripts. Keeps existing data unless fresh,
// or unless the Postgres container restarted (it keeps its data in RAM).
import { execFileSync } from "node:child_process";
import { local, ports, tenant } from "../shared/stack";

type Run = (cmd: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; logName?: string }) => Promise<void>;
interface Options {
  fresh: boolean;
  serverDir: string;
  env: NodeJS.ProcessEnv;
  compose: string[];
  run: Run;
}

const MARKER = "e2e_marker";

export async function seed({ fresh, serverDir, env, compose, run }: Options) {
  const sql = (query: string) =>
    execFileSync("docker", [...compose, "exec", "-T", "postgres", "psql", "-U", env.DATABASE_USERNAME!, "-d", env.DATABASE_NAME!, "-v", "ON_ERROR_STOP=1", "-tAc", query])
      .toString()
      .trim();
  const seeded = sql(`select to_regclass('public.${MARKER}') is not null`) === "t";
  if (seeded && !fresh) {
    console.log("[e2e seed] keeping existing data (pass --fresh to start over)");
    await run("yarn", ["migration:run"], { cwd: serverDir, env, logName: "seed.log" });
    return;
  }
  sql("drop schema public cascade; create schema public;");
  await fetch(`${local(ports.mailpit)}/api/v1/messages`, { method: "DELETE" });

  const yarn = (script: string) => run("yarn", ["--silent", script], { cwd: serverDir, env, logName: `seed-${script.replace(":", "-")}.log` });
  await yarn("migration:run");
  await yarn("seed:users");
  // Needs the owner that seed:users creates; the roles themselves already come from migrations.
  await yarn("seed:roles");
  await yarn("seed:security-questions");

  // Prescribers are blocked with 402 when the tenant has no subscription; billing is not under test.
  sql(`update tenants set "isExemptFromBilling" = true where subdomain = '${tenant}'`);
  sql(`create table ${MARKER} (created_at timestamptz default now()); insert into ${MARKER} default values;`);
  console.log("[e2e seed] done");
}
