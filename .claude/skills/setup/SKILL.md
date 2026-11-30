---
name: setup
description: Set up a machine to run the pharmacy E2E suite (pharmacy-e2e) from scratch on Linux, macOS or Windows - check what is installed, print the plan, install what the agent can install itself, hand the user one list of the steps only they can do (sudo/admin, Docker, sign-in), then verify with a first run. Use when the user says "setup", "/setup", "set up the e2e suite", "install everything", "get the e2e tests running on my machine", or a fresh laptop needs the suite.
---

# Setup

You, the agent, set up the machine. There is no setup script; this file is the source of truth. The suite needs **no secrets**: every backend value lives in `infrastructure/backend/env.e2e` and is fake.

Flow: **1 inspect and plan** → **2 agent installs** → **3 user steps** → **4 verify and first run**. Phase 1 is read-only and always runs first, so setup can be re-run any time and picks up where it stopped.

## Fixed values

| Thing | Value |
|---|---|
| Workspace | Parent folder of `pharmacy-e2e/` (`~/Projects/pharmacy` on the maintainer's machine). No spaces in the path, not OneDrive |
| Repos, side by side | `prescriber-portal-server/`, `prescriber-portal-client/`, `pharmacy-e2e/` |
| Repo remotes | `git@github.com:pharmacylive-rx/prescriber-portal-server.git`, `git@github.com:pharmacylive-rx/prescriber-portal-client.git` |
| Node | 22.23+, 24.22+ or 26.12+ (the repos' `engines`). Install 26.13.1 if none fits |
| Yarn | 1.22.x for the server (`packageManager: yarn@1.22.22`). Node 25+ no longer bundles corepack |
| Docker | Engine (Linux) or Docker Desktop (macOS/Windows), compose v2 |
| Browser | Installed Google Chrome. Fallback: Playwright's bundled Chromium with `PW_CHANNEL=` (empty) |
| Ports | 8100 backend, 3002 portal, 5433 Postgres, 9090 S3 stand-in, 8025/1025 Mailpit |

## How to run commands

- **Each tool call is a fresh shell.** PATH changes don't carry over. Prefix Node commands with the Node you found, e.g. `PATH=$(mise where node@26.13.1)/bin:$PATH` or `. ~/.nvm/nvm.sh && nvm use 26 >/dev/null &&`.
- **You cannot type a sudo password, accept a UAC prompt, restart the machine, sign in to GitHub or start Docker Desktop.** Those go to phase 3. Never run `sudo` yourself.
- **Windows:** the shell is Git Bash. Run PowerShell-only commands as `powershell.exe -NoProfile -Command '...'`.

## Phase 1: inspect and plan (read-only)

Run every check. Install nothing yet.

| # | Item | Check | Pass |
|---|---|---|---|
| 1 | OS | `uname -sm` (Windows: `[Environment]::OSVersion.Version`) | Linux x86_64/arm64, macOS, Windows 10/11 |
| 2 | RAM / disk | `free -g` / `df -h <workspace>` | ≥ 8 GB RAM (warn below 16); ≥ 10 GB free |
| 3 | Workspace path | no space, not under OneDrive | |
| 4 | Node | `node -v`; also `mise where node@26.13.1`, `~/.nvm/nvm.sh` | a version from Fixed values is reachable |
| 5 | Yarn | `yarn --version` (with the chosen Node on PATH) | `1.22.x` |
| 6 | Docker | `docker info --format '{{.ServerVersion}}'`; `docker compose version`; Linux: `docker` in `id -nG` | engine running, compose v2 |
| 7 | Chrome | `google-chrome-stable --version` / `google-chrome --version`; macOS `/Applications/Google Chrome.app`; Windows `C:\Program Files\Google\Chrome\Application\chrome.exe` | installed (else plan the bundled-Chromium fallback) |
| 8 | Repos | each folder exists; `git -C <repo> branch --show-current`; `git -C <repo> status --porcelain \| head` | both repos present |
| 9 | GitHub access (only if a repo is missing) | `git ls-remote git@github.com:pharmacylive-rx/prescriber-portal-server.git HEAD` | prints a hash |
| 10 | Server deps | `prescriber-portal-server/node_modules/.bin/nest` exists | present |
| 11 | Client deps | `prescriber-portal-client/node_modules/next/package.json` exists | present |
| 12 | Suite deps | `pharmacy-e2e/node_modules/.bin/playwright` exists | present |
| 13 | Ports | `ss -ltn` (macOS `lsof -iTCP -sTCP:LISTEN`, Windows `netstat -ano`) for the ports in Fixed values | all free, or held by this suite's own containers (`docker ps --filter name=pharmacy-e2e`) |
| 14 | Compose file | `docker compose -f pharmacy-e2e/infrastructure/docker-compose.yml config -q` | exits 0 |

Print the plan as one table: item, needed, found, action (`ok` / `install` / `configure`), **who** (`agent` / `you`). Under it, two numbered lists: "I will do" and "You will need to do" (mark anything that needs sudo/admin or a re-login). **Hard stop:** a workspace path with a space or in OneDrive; tell the user to move it. Wait for the user to confirm.

## Phase 2: agent installs (no sudo, no admin)

Before each step print `==> <step>` and one line on what it does. After each, rerun its phase 1 check. On failure, show the error, fix the cause, retry once, then move the item to phase 3 with what the user must do.

1. **Node**, only if none fits. Prefer what the machine already uses:
   - mise present: `mise install node@26.13.1`. If the workspace has no `mise.toml`, write one with `[tools]\nnode = "26.13.1"` and run `mise trust` on it.
   - otherwise nvm (install v0.40.3 if missing: `curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash`), then `nvm install 26.13.1`.
   - Windows without either: download `https://nodejs.org/dist/v26.13.1/node-v26.13.1-win-x64.zip`, unpack to `%USERPROFILE%\sdks\`, add it to the user PATH.
   - Never remove other Node versions.
2. **Yarn 1.22**, only if `yarn --version` is missing or not 1.x: `npm install -g yarn@1.22.22` with the chosen Node on PATH. With mise or nvm this installs into that Node's own prefix, so no sudo. With a system Node that would need sudo, use `npx yarn@1.22.22` in every server command instead.
3. **Repos**, only the missing ones: `git clone <remote> <workspace>/<repo>`. Leave existing repos on their current branch; never switch branches, pull, or touch uncommitted work. An auth error goes to phase 3.
4. **Server deps:** in `prescriber-portal-server/`, `yarn install --frozen-lockfile`. Never `npm install` there (a `preinstall` guard blocks npm).
5. **Client deps:** in `prescriber-portal-client/`, `npm ci --no-audit --no-fund`.
6. **Suite deps:** in `pharmacy-e2e/`, `npm ci --no-audit --no-fund`. If Chrome is missing, also run `npx playwright install chromium` (the fallback browser) and tell the user to run tests with `PW_CHANNEL=` set to an empty value.
7. **Pull the Docker images early** (they are large): `docker compose -f pharmacy-e2e/infrastructure/docker-compose.yml pull`, if Docker already runs.

## Phase 3: user steps

Print **one** numbered list of everything only the user can do, each with the exact command and why. Skip the items already `ok`. Then wait for "done". If a step needs a re-login or restart, tell them to come back and say `setup` again.

**Linux** (run with `! ` in this session, or in a terminal):
1. Docker, if missing: install Docker Engine and the compose plugin from your distro (Ubuntu: `sudo apt-get install -y docker.io docker-compose-v2`; Arch: `sudo pacman -S docker docker-compose`).
2. Docker service and group: `sudo systemctl enable --now docker && sudo usermod -aG docker $USER`, then log out and back in (until then, test with `sg docker -c "docker info"`).
3. Chrome, if wanted instead of the bundled Chromium: install Google Chrome from your distro or google.com/chrome.
4. Playwright system libraries, only if the bundled Chromium is used and fails to start: `cd pharmacy-e2e && sudo npx playwright install-deps chromium`.

**macOS:**
1. Docker Desktop (or OrbStack): install it and start it once.
2. Google Chrome, if missing.

**Windows** (PowerShell as administrator where noted):
1. Docker Desktop with the WSL 2 backend (admin), then restart and start Docker Desktop until "Engine running". Docker Desktop needs a paid plan at companies over 250 staff or USD 10M revenue.
2. Google Chrome, if missing.

**Everyone:**
- GitHub, if a clone failed: an SSH key with access to `pharmacylive-rx` (`ssh -T git@github.com` should greet you), then say `setup` again.
- Free any port from Fixed values that something else holds (usually an old `npm run up`: stop it with Ctrl+C).

## Phase 4: verify and first run

1. Rerun every phase 1 check and print the table again. Every row must be `ok`, or listed with what is left and who does it.
2. Ask before the first run, because it takes several minutes (it migrates and seeds Postgres and builds the client once):
   ```
   cd pharmacy-e2e && npm run e2e -- pharmacy-web --fresh
   ```
   With the bundled Chromium: `PW_CHANNEL= npm run e2e -- pharmacy-web --fresh`.
3. Report pass or fail. On failure, point at `pharmacy-e2e/reports/pharmacy-web/logs/` (`backend.log`, `build-web.log`, `seed-*.log`) and `npx playwright show-report reports/html`.
4. Then tell the user the everyday commands:
   - `npm run e2e -- <pharmacy-web|prescriber-web|usecases|UC-00001>`
   - `--headed`, `--speed 500`, `--ui`
   - `npm run up` to explore by hand (portal http://localhost:3002, Mailpit http://localhost:8025)
   - `docker compose -f infrastructure/docker-compose.yml down` to stop the containers

## Rules

- Never commit, push, merge or add git hooks in any repo.
- Never point anything at staging, production, AWS or any real service. Never put a real key in `infrastructure/backend/env.e2e`, and never weaken `infrastructure/backend/guard.cjs`.
- Never read, print or copy values from the repos' `.env` / `.env.local` files. The suite doesn't need them.
- Never switch branches, pull, stash or reset in the app repos; the suite tests them as they are.
- Install only what this file lists; ask before anything else.
