import { unique } from "./random";
import type { Announcement } from "../apps/pharmacy-web/steps/announcements";

export const newAnnouncement = (): Announcement => ({
  title: unique("E2E notice"),
  summary: "Holiday hours: the pharmacy closes at 2pm on Friday.",
});
