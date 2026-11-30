# pharmacy-e2e

End-to-end Playwright tests for the PharmacyLive prescriber portal: the real Next.js client driving the real NestJS backend, the same way a pharmacy and a prescriber use it.

Same shape as `carbee-e2e`: a runner that starts a throwaway local stack, per-app tests, and cross-app use cases registered by code. Nothing talks to staging, production, AWS, SendGrid, Stripe or a fax provider.

## How it works

```
~/Projects/pharmacy/
├── prescriber-portal-server/   tested as it is on disk (your branch and uncommitted edits)
├── prescriber-portal-client/   tested as it is on disk
└── pharmacy-e2e/               this folder
```

`npm run e2e -- <target>` does, in order:

1. **Guard** ([`infrastructure/backend/guard.cjs`](infrastructure/backend/guard.cjs)) checks the backend env and stops unless the database is local and named `*_e2e`, Secrets Manager is off, AWS points at local endpoints with fake keys, and every real integration key is empty.
2. **Docker** ([`infrastructure/docker-compose.yml`](infrastructure/docker-compose.yml)) starts Postgres 16 (in RAM, port 5433), an S3 stand-in (9090) and Mailpit (8025).
3. **Seed** ([`seed/seed.ts`](seed/seed.ts)) runs the server's own `migration:run`, `seed:users`, `seed:roles` and `seed:security-questions`, then makes the `dev` tenant billing-exempt. Skipped when already seeded, unless `--fresh`.
4. **Backend** runs from source with ts-node on :8100, with [`infrastructure/backend/env.e2e`](infrastructure/backend/env.e2e) and [`stubs.cjs`](infrastructure/backend/stubs.cjs) preloaded: SendGrid mail goes to Mailpit, and any HTTP call to a non-local host is refused and logged.
5. **Client** is copied to `.state/web` and built with `next build` (skipped when the code is unchanged), then served on :3002.
6. **Playwright** runs the target's tests. The browser can only reach localhost.

Your repos' `.env` values, `dist/` and `.next/` are never used or written (only the server `.env`'s key names are read, to blank them), so the suite runs next to `yarn start:dev` and `npm run dev` without clashing (ports 8000/3000 vs 8100/3002).

## Requirements

| Tool | Version |
|---|---|
| Node.js | 22.23+, 24.22+ or 26.12+ (the repos' `engines`; `mise.toml` in the workspace pins 26) |
| Docker | Engine with compose v2 |
| Google Chrome | installed (Playwright uses it; set `PW_CHANNEL=` to use the bundled Chromium instead) |

## Setup

No secrets to share: everything the backend needs is fake and already in [`infrastructure/backend/env.e2e`](infrastructure/backend/env.e2e).

**With Claude Code:** open Claude Code in `pharmacy-e2e/` and say `setup` (or `/setup`). From the workspace folder it shows up as `/pharmacy-e2e:setup`. The skill in [`.claude/skills/setup/`](.claude/skills/setup/SKILL.md) checks what is installed, prints the plan, installs what it can (Node, yarn, repo clones, dependencies, Docker images), lists the few steps only you can do (Docker, Chrome, sudo), then verifies with a first run. It never switches branches or touches uncommitted work in the app repos.

**By hand:**

1. Clone `prescriber-portal-server` and `prescriber-portal-client` next to this folder.
2. Install the tools in [Requirements](#requirements) (yarn 1.22 for the server: `npm install -g yarn@1.22.22` if missing).
3. Install dependencies: `yarn install --frozen-lockfile` in the server, `npm ci` in the client, `npm ci` here.
4. First run (several minutes; it seeds the database and builds the client once): `npm run e2e -- pharmacy-web --fresh`.

## Commands

```bash
npm run e2e -- pharmacy-web               # pharmacy staff tests
npm run e2e -- prescriber-web             # prescriber tests
npm run e2e -- usecases                   # every flow in flows/usecases.json
npm run e2e -- UC-00001 --headed --speed 500   # one flow, watch it, slowed down
npm run e2e -- pharmacy-web --fresh       # wipe Postgres and Mailpit, seed again
npm run e2e -- pharmacy-web --grep login  # any other args go to Playwright (--ui, --debug, ...)
npm run up                                # start everything for manual exploration, no tests
npx playwright show-report reports/html   # HTML report with traces
npm run report                            # last run as a table
docker compose -f infrastructure/docker-compose.yml down   # stop Postgres, S3, Mailpit (wipes data)
```

Logs for the backend, seed, client build and server are in `reports/<target>/logs/`.

| Service | URL |
|---|---|
| Portal | http://localhost:3002/auth/signin |
| Backend | http://localhost:8100 (Swagger at `/api`) |
| Mailpit | http://localhost:8025 |

## Personas

Created by the server's `scripts/seed-users.ts` in the `dev` tenant, all with `Password123!`, all MFA-exempt in E2E. See [`seed/personas.ts`](seed/personas.ts).

| Persona | Email | Role |
|---|---|---|
| `pharmacyAdmin` | admin@dev.com | pharmacy_admin |
| `technician` | tech@dev.com | pharmacy_technician |
| `prescriber` | doctor@clinic.com | prescriber + business_admin, Johnson Medical Clinic |

## Layout

```
pharmacy-e2e/
├── .claude/skills/setup/  Claude Code skill: say "setup" to prepare a machine
├── run.ts                 runner: guard, docker, seed, backend, client build, Playwright
├── report.ts              prints the last run's results
├── playwright.config.ts   projects: pharmacy-session, pharmacy-web, prescriber-web, usecases
├── infrastructure/        docker-compose, backend/ (env.e2e, guard, stubs)
├── seed/                  seeding and personas
├── shared/                stack ports, web/ (browser lock-down, login), mail.ts (read Mailpit)
├── data/                  unique test data builders
├── apps/<app>/
│   ├── steps/             reusable actions (publish an announcement, ...)
│   ├── setup/             one-time setup (saved login session)
│   └── tests/             the app's own tests
└── flows/
    ├── usecases.json      registry: code, name, description, apps, file
    ├── usecases.ts        checks the registry before a run
    ├── fixtures.ts        one signed-in browser per persona (pharmacy, prescriber)
    └── usecases/          one flow per file, uc-<code>.<story>.spec.ts
```

"Apps" are the role-based portals of the one client build: `pharmacy-web` (pharmacy staff) and `prescriber-web` (prescribers and their practice staff).

## Writing tests

- **Tests call steps, steps call shared helpers.** Put reusable actions in `apps/<app>/steps/`, so single-app tests and flows share them.
- **Use unique data.** Data is kept between runs, so name records with `unique()` from [`data/random.ts`](data/random.ts) or a builder in [`data/`](data/).
- **Pharmacy tests start logged in.** `pharmacy-session` logs the admin in once and saves the session.
- **Flows get one browser per persona.** Import `test` from [`flows/fixtures.ts`](flows/fixtures.ts) for signed-in `pharmacy` and `prescriber` pages.
- **A flow is a registered use case.** Add it to [`flows/usecases.json`](flows/usecases.json) with the next free code, name the file `uc-<code>.<story>.spec.ts`, give it one `test.describe` named `<code> <use case>` and one `test.step` per user-story sentence. An unregistered file stops the run.
- **Emails** (OTP, invites, password reset) land in Mailpit; read them with `latestMail()` from [`shared/mail.ts`](shared/mail.ts).
- **New integration under test?** Point it at a local stand-in in `env.e2e` and teach `guard.cjs` to require it, so it stays fail-closed.

## Safety

- The guard runs in the runner and again inside the backend process.
- Children get only the E2E env, never your shell's (no AWS profile or token leaks in), and every key in the server's `.env` that `env.e2e` doesn't set is passed as empty so Nest can't fill it from `.env`.
- `AWS_ENDPOINT_URL` points every AWS service except S3 at a closed local port, so SQS, Lambda, Bedrock, CloudWatch and Secrets Manager fail locally. The order-gateway relay poller logs `ECONNREFUSED 127.0.0.1:9` every 10 s; that is expected.
- `env.e2e` holds only fake values and is safe to commit.

## Contributors

- Kashif Kamran ([@Kashif-Kamran](https://github.com/Kashif-Kamran))
