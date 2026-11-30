import { test } from "../../../shared/web/browser";
import { newAnnouncement } from "../../../data/announcement";
import { publishAnnouncement } from "../steps/announcements";

test("pharmacy admin publishes an announcement to all clinics", async ({ page }) => {
  await publishAnnouncement(page, newAnnouncement());
});
