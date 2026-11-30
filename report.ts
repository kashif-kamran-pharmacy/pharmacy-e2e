// Prints the last run's results (reports/results.json) as a table. Usage: npm run report [-- --json]
import fs from "node:fs";
import path from "node:path";

type Result = { status: string; duration: number; error?: { message?: string } };
type Spec = { title: string; file: string; line: number; tests: { projectName: string; results: Result[] }[] };
type Suite = { specs?: Spec[]; suites?: Suite[] };

const file = path.join(__dirname, "reports", "results.json");
if (!fs.existsSync(file)) {
  console.error("No results yet. Run tests first (npm run e2e -- <app>).");
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(file, "utf8"));

const rows: Record<string, string | number>[] = [];
const walk = (s: Suite) => {
  s.specs?.forEach((spec) =>
    spec.tests.forEach((t) => {
      const last = t.results.at(-1);
      rows.push({
        project: t.projectName,
        test: spec.title,
        file: `${spec.file}:${spec.line}`,
        status: last?.status ?? "skipped",
        seconds: Math.round((last?.duration ?? 0) / 100) / 10,
        error: last?.error?.message?.replace(/\u001b\[[0-9;]*m/g, "").split("\n")[0] ?? "",
      });
    }),
  );
  s.suites?.forEach(walk);
};
report.suites.forEach(walk);

const { expected, unexpected, flaky, skipped, duration } = report.stats;
const summary = { started: report.stats.startTime, passed: expected, failed: unexpected, flaky, skipped, seconds: Math.round(duration / 1000) };

if (process.argv.includes("--json")) console.log(JSON.stringify({ summary, tests: rows }, null, 2));
else {
  console.table([summary]);
  console.table(rows);
}
