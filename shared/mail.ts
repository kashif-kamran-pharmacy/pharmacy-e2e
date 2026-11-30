// Reads the emails the backend sent (caught by Mailpit), e.g. OTP codes and invite links.
import { expect } from "@playwright/test";
import { local, ports } from "./stack";

const api = `${local(ports.mailpit)}/api/v1`;

interface Summary { ID: string; Subject: string; Created: string }

// Waits for the newest email to `to` received after `since`, and returns its text.
export async function latestMail(to: string, since = new Date(0)) {
  let found: Summary | undefined;
  await expect
    .poll(async () => {
      const res = await fetch(`${api}/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=1`);
      found = ((await res.json()) as { messages: Summary[] }).messages.find((m) => new Date(m.Created) >= since);
      return Boolean(found);
    }, { message: `email to ${to}`, timeout: 30_000 })
    .toBe(true);
  const message = (await (await fetch(`${api}/message/${found!.ID}`)).json()) as { Subject: string; Text: string; HTML: string };
  return { subject: message.Subject, text: message.Text, html: message.HTML };
}
