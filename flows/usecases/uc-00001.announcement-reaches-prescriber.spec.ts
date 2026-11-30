import { test } from "../fixtures";
import { newAnnouncement } from "../../data/announcement";
import { publishAnnouncement } from "../../apps/pharmacy-web/steps/announcements";
import { expectAnnouncement } from "../../apps/prescriber-web/steps/announcements";

test.describe("UC-00001 Pharmacy publishes an announcement and a prescriber sees it", () => {
  test("announcement reaches the prescriber", async ({ pharmacy, prescriber }) => {
    const a = newAnnouncement();
    await test.step("pharmacy admin publishes an announcement to all clinics", () => publishAnnouncement(pharmacy, a));
    await test.step("prescriber finds it in Announcements", () => expectAnnouncement(prescriber, a.title));
  });
});
