// Usage: npm run e2e -- <pharmacy-web|prescriber-web|external-api|up|usecases|UC-00000...> [--fresh] [--speed <ms>] [playwright args]
//   e.g. npm run e2e -- pharmacy-web --headed      npm run e2e -- UC-00001 --headed --speed 500
// Data from earlier runs is kept; --fresh wipes Postgres and Mailpit and seeds again.
// Tests the working copies next to this folder (prescriber-portal-server, prescriber-portal-client) as they are on disk.
// Their .env values, dist/ and .next/ are never used or written: the backend runs from source with infrastructure/backend/env.e2e,
// and the client is built from a snapshot in .state/web.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { personas } from "./seed/personas";
import { seed } from "./seed/seed";
import { local, ports } from "./shared/stack";
import { loadUseCases, usecasesDir, type UseCase } from "./flows/usecases";
const { check } = require("./infrastructure/backend/guard.cjs");

const win = process.platform === "win32";
const root = __dirname;
const workspace = process.env.WORKSPACE ?? path.resolve(root, "..");
const serverDir = process.env.SERVER_DIR ?? path.join(workspace, "prescriber-portal-server");
const clientDir = process.env.CLIENT_DIR ?? path.join(workspace, "prescriber-portal-client");
const webDir = path.join(root, ".state", "web");
const compose = ["compose", "-f", path.join(root, "infrastructure", "docker-compose.yml")];

// Each portal is a set of roles on the one client build; a target runs its folder's tests.
const portals = ["pharmacy-web", "prescriber-web", "external-api"];

const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const isCode = (a: string) => /^UC-\d{5}$/i.test(a);
const [target] = args;
const codes = args.filter(isCode).map((c) => c.toUpperCase());
const speedAt = args.findIndex((a) => a === "--speed" || a.startsWith("--speed="));
const speed = speedAt < 0 ? undefined : args[speedAt].includes("=") ? args[speedAt].split("=")[1] : args[speedAt + 1];
if (speedAt >= 0 && !/^\d+$/.test(speed ?? "")) fail("--speed needs a number of milliseconds, e.g. --speed 500");
const speedArgs = speedAt < 0 ? [] : args[speedAt].includes("=") ? [speedAt] : [speedAt, speedAt + 1];
const testArgs = args.slice(1).filter((a, i) => a !== "--fresh" && !isCode(a) && !speedArgs.includes(i + 1));

let useCases: UseCase[] | undefined;
if (target === "usecases" || isCode(target ?? "")) {
  let all: UseCase[] = [];
  try {
    all = loadUseCases();
  } catch (e) {
    fail((e as Error).message);
  }
  const unknown = codes.filter((c) => !all.some((u) => u.code === c));
  if (unknown.length) fail(`Unknown use case ${unknown.join(", ")}. Registered: ${all.map((u) => u.code).join(", ")}`);
  useCases = target === "usecases" ? all : all.filter((u) => codes.includes(u.code));
} else if (target !== "up" && !portals.includes(target)) {
  fail(`usage: npm run e2e -- <${portals.join("|")}|up|usecases|UC-00000...> [--fresh] [--speed <ms>] [playwright args]`);
}
const report = useCases ? "usecases" : target;
const logs = path.join(root, "reports", report, "logs");
fs.mkdirSync(logs, { recursive: true });

const children: ChildProcess[] = [];
process.on("exit", () => children.forEach((c) => c.kill("SIGKILL")));
process.on("SIGINT", () => process.exit(130));

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
const step = (msg: string) => console.log(`\n==> ${msg}`);
const log = (name: string) => fs.openSync(path.join(logs, name), "w");
const tail = (name: string, n: number) => fs.readFileSync(path.join(logs, name), "utf8").split("\n").slice(-n).join("\n");

// Only what a process needs to start, plus the E2E values: nothing from the caller's shell (AWS profiles, tokens) leaks in.
const base = Object.fromEntries(
  ["HOME", "USER", "LANG", "TERM", "TMPDIR", "SHELL", "XDG_RUNTIME_DIR", "SystemRoot", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "ComSpec", "PATHEXT"]
    .filter((k) => process.env[k] !== undefined)
    .map((k) => [k, process.env[k]!]),
);
// The same Node that runs this script runs every child, so yarn and npm get a version the repos accept.
base.PATH = [path.dirname(process.execPath), process.env.PATH].join(path.delimiter);

const envKeys = (file: string) => (fs.existsSync(file) ? Object.keys(parseEnv(fs.readFileSync(file, "utf8"))) : []);
const e2eEnv = parseEnv(fs.readFileSync(path.join(root, "infrastructure", "backend", "env.e2e"), "utf8")) as Record<string, string>;
// Nest and dotenv fill in any key missing from the environment from the repo's .env, so every such key is set empty here.
const blanks = Object.fromEntries(envKeys(path.join(serverDir, ".env")).filter((k) => !(k in e2eEnv)).map((k) => [k, ""]));
const serverEnv: NodeJS.ProcessEnv = {
  ...base,
  ...blanks,
  ...e2eEnv,
  MFA_EXEMPT_EMAILS: Object.values(personas).map((p) => p.email).join(","),
  E2E_MAILPIT_URL: local(ports.mailpit),
  TS_NODE_TRANSPILE_ONLY: "true",
};
const backendUrl = local(ports.backend);
const webUrl = local(ports.web);
const partnerUrl = local(ports.partnerApi);
const webEnv: NodeJS.ProcessEnv = {
  ...base,
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_API_URL: backendUrl,
  API_URL: backendUrl,
  NEXTAUTH_URL: webUrl,
  NEXTAUTH_SECRET: "e2e-nextauth-secret-0000000000000000",
  ENCRYPTION_KEY: e2eEnv.ENCRYPTION_KEY,
  AUDIT_SERVICE_API_KEY: e2eEnv.AUDIT_SERVICE_API_KEY,
  AUDIT_HMAC_SECRET: e2eEnv.AUDIT_HMAC_SECRET,
  NEXT_PUBLIC_DISABLE_AUDIT: "true",
};

// .cmd files (yarn, npm on Windows) only start through a shell.
function run(cmd: string, cmdArgs: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; logName?: string; low?: boolean } = {}) {
  return new Promise<void>((resolve, reject) => {
    const out = opts.logName ? log(opts.logName) : "inherit";
    const p = spawn(win ? `"${cmd}"` : cmd, cmdArgs, { cwd: opts.cwd, env: opts.env, stdio: ["ignore", out, out], shell: win });
    if (opts.low && p.pid) os.setPriority(p.pid, os.constants.priority.PRIORITY_LOW);
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

function start(cmd: string, cmdArgs: string[], cwd: string, logName: string, env: NodeJS.ProcessEnv) {
  const out = log(logName);
  const p = spawn(win ? `"${cmd}"` : cmd, cmdArgs, { cwd, env, stdio: ["ignore", out, out], shell: win });
  children.push(p);
  return p;
}

async function up(url: string) {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
}

async function waitFor(url: string, logName: string, seconds = 60) {
  for (let i = 0; i < seconds; i++) {
    if (await up(url)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  fail(`Timed out waiting for ${url}. Last lines of ${path.join(logs, logName)}:\n${tail(logName, 30)}`);
}

const sha1 = (data: string | Buffer) => createHash("sha1").update(data).digest("hex").slice(0, 8);
const git = (dir: string, ...gitArgs: string[]) => execFileSync("git", ["-C", dir, ...gitArgs], { maxBuffer: 1 << 28 });
// HEAD, uncommitted edits (untracked files included) and the build env: any change triggers a rebuild.
function buildStamp(appDir: string, env: NodeJS.ProcessEnv) {
  const untracked = git(appDir, "ls-files", "--others", "--exclude-standard", "-z").toString().split("\0").filter(Boolean);
  const edits = Buffer.concat([git(appDir, "diff", "HEAD"), ...untracked.map((f) => fs.readFileSync(path.join(appDir, f)))]);
  return [git(appDir, "rev-parse", "HEAD").toString().trim(), sha1(edits), sha1(JSON.stringify(env))].join("-");
}

const skip = new Set(["node_modules", ".next", ".git", "tsconfig.tsbuildinfo"]);
async function buildWeb() {
  const stampFile = path.join(webDir, ".next", ".e2e-stamp");
  const stamp = buildStamp(clientDir, webEnv);
  if (fs.existsSync(stampFile) && fs.readFileSync(stampFile, "utf8") === stamp) return;
  // Copy the working tree, keeping the old .next for Next's build cache.
  for (const entry of fs.existsSync(webDir) ? fs.readdirSync(webDir) : [])
    if (entry !== ".next") fs.rmSync(path.join(webDir, entry), { recursive: true, force: true });
  fs.cpSync(clientDir, webDir, {
    recursive: true,
    filter: (src) => {
      const name = path.basename(src);
      return !skip.has(name) && !name.startsWith(".env");
    },
  });
  fs.symlinkSync(path.join(clientDir, "node_modules"), path.join(webDir, "node_modules"), "junction");
  await run(process.execPath, ["scripts/copy-pdfjs-wasm.mjs"], { cwd: webDir, env: webEnv, logName: "build-web.log" });
  await run(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "build"], {
    cwd: webDir,
    env: webEnv,
    logName: "build-web.log",
    low: true,
  }).catch(() => fail(tail("build-web.log", 40)));
  fs.writeFileSync(stampFile, stamp);
}

async function main() {
  step("Checking prerequisites");
  if (Number(process.versions.node.split(".")[0]) < 22) fail(`Node ${process.version} is too old: the repos need 22.23+, 24.22+ or 26.12+ (mise: run from ~/Projects/pharmacy)`);
  for (const dir of [serverDir, clientDir]) if (!fs.existsSync(path.join(dir, "node_modules"))) fail(`Install dependencies in ${dir} first`);
  const guardErrors: string[] = check(serverEnv);
  if (guardErrors.length) fail(`[e2e guard] refusing to start:\n  ${guardErrors.join("\n  ")}`);

  step("Starting Postgres, the S3 stand-in and Mailpit");
  await run("docker", [...compose, "up", "-d", "--wait"]);

  step(fresh ? "Wiping and seeding" : "Seeding (keeps existing data)");
  if (fresh) fs.rmSync(path.join(root, ".state", "flows"), { recursive: true, force: true });
  await seed({ fresh, serverDir, env: serverEnv, compose, run }).catch((e: Error) => fail(`${e.message} (see the seed-*.log files in ${logs})`));

  step(`Starting backend on :${ports.backend} (from source)`);
  if (await up(backendUrl)) fail(`:${ports.backend} is already in use (stale backend?)`);
  const register = (m: string) => require.resolve(m, { paths: [serverDir] });
  start(
    process.execPath,
    [
      "-r", register("ts-node/register/transpile-only"),
      "-r", register("tsconfig-paths/register"),
      "-r", path.join(root, "infrastructure", "backend", "guard.cjs"),
      "-r", path.join(root, "infrastructure", "backend", "stubs.cjs"),
      path.join("apps", "portal-api", "src", "main.ts"),
    ],
    serverDir,
    "backend.log",
    { ...serverEnv, E2E_GUARD: "preload" },
  );

  step(`Starting the partner API on :${ports.partnerApi} (from source)`);
  if (await up(partnerUrl)) fail(`:${ports.partnerApi} is already in use (stale partner API, or yarn start:dev of external-api?)`);
  start(
    process.execPath,
    [
      "-r", register("ts-node/register/transpile-only"),
      "-r", register("tsconfig-paths/register"),
      "-r", path.join(root, "infrastructure", "backend", "guard.cjs"),
      "-r", path.join(root, "infrastructure", "backend", "stubs.cjs"),
      path.join("apps", "external-api", "src", "main.ts"),
    ],
    serverDir,
    "partner-api.log",
    { ...serverEnv, EXTERNAL_API_PORT: String(ports.partnerApi), E2E_GUARD: "preload" },
  );

  step("Building the client (skipped when unchanged)");
  await buildWeb();
  await waitFor(backendUrl, "backend.log", 240);
  await waitFor(`${partnerUrl}/docs`, "partner-api.log", 240);

  step(`Serving the client on :${ports.web}`);
  if (await up(webUrl)) fail(`:${ports.web} is already in use`);
  start(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(ports.web)], webDir, "web.log", webEnv);
  await waitFor(webUrl, "web.log");

  if (target === "up") {
    step("Ready. Press Ctrl+C to stop (Postgres, S3 and Mailpit keep running in Docker).");
    console.log(`  Portal    ${webUrl}/auth/signin`);
    for (const p of Object.values(personas)) console.log(`            ${p.role.padEnd(16)} ${p.email} / ${p.password}`);
    console.log(`  Backend   ${backendUrl}  (Swagger at /api)`);
    console.log(`  Partner   ${partnerUrl}  (docs at /docs)`);
    console.log(`  Mailpit   ${local(ports.mailpit)}  (every email the backend sends)`);
    console.log(`  Logs      ${logs}`);
    return;
  }

  step("Running playwright tests");
  const cli = require.resolve("@playwright/test/cli");
  const selection = useCases
    ? ["--project=usecases", ...useCases.map((u) => path.relative(root, path.join(usecasesDir, u.file)))]
    : [`--project=${target}`];
  useCases?.forEach((u) => console.log(`  ${u.code}  ${u.name}`));
  const tests = spawn(process.execPath, [cli, "test", ...selection, ...testArgs], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...(speed && { SLOWMO: speed }) },
  });
  tests.on("exit", (code) => process.exit(code ?? 1));
}

main().catch((e) => fail(e.message));
