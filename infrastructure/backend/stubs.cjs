// Preloaded into the backend: SendGrid mail goes to Mailpit, and any HTTP call to a non-local host is refused.
const { createRequire } = require("node:module");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");

const mod = createRequire(path.join(process.cwd(), "package.json"));
const allowed = (process.env.E2E_ALLOWED_HOSTS || "localhost,127.0.0.1").split(",").map((h) => h.trim());
const mailpit = process.env.E2E_MAILPIT_URL || "http://localhost:8025";

const hostOf = (input) => {
  try {
    if (typeof input === "string" || input instanceof URL) return new URL(String(input)).hostname;
    if (input && typeof input === "object") return (input.hostname || input.host || "localhost").split(":")[0];
  } catch {}
  return "";
};
const blocked = (host) => host && !allowed.includes(host.replace(/^\[|\]$/g, ""));
const refuse = (host) => {
  console.log(`[e2e] blocked external call to ${host}`);
  return new Error(`[e2e] external call to ${host} blocked`);
};

for (const lib of [http, https]) {
  for (const name of ["request", "get"]) {
    const original = lib[name];
    lib[name] = function (input, ...rest) {
      const host = hostOf(input);
      if (blocked(host)) throw refuse(host);
      return original.call(this, input, ...rest);
    };
  }
}
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const host = hostOf(input instanceof Request ? input.url : input);
  return blocked(host) ? Promise.reject(refuse(host)) : realFetch(input, init);
};

const people = (v) =>
  (Array.isArray(v) ? v : v ? [v] : []).map((p) => (typeof p === "string" ? { Email: p } : { Email: p.email, Name: p.name }));

async function send(msg) {
  const list = Array.isArray(msg) ? msg : [msg];
  for (const m of list) {
    const text = m.text || (m.templateId ? `template ${m.templateId}\n${JSON.stringify(m.dynamicTemplateData ?? {}, null, 2)}` : "");
    const res = await realFetch(`${mailpit}/api/v1/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        From: people(m.from)[0] ?? { Email: "e2e@example.com" },
        To: people(m.to),
        Cc: people(m.cc),
        Bcc: people(m.bcc).map((p) => p.Email),
        Subject: m.subject || (m.templateId ? `template ${m.templateId}` : "(no subject)"),
        Text: text,
        HTML: m.html || undefined,
      }),
    });
    if (!res.ok) throw new Error(`Mailpit send -> ${res.status} ${await res.text()}`);
  }
  return [{ statusCode: 202, headers: {}, body: "" }, {}];
}

const sgMail = mod("@sendgrid/mail");
sgMail.send = send;
Object.getPrototypeOf(sgMail).send = send;
