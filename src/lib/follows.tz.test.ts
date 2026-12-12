// The follow-feed windows compare UTC dates; this file runs them in a zone west of UTC to prove the
// machine's own zone never leaks in. Set before any Date is used (the imports below create none).
const zoneBefore = process.env.TZ;
process.env.TZ = "America/New_York";

import { afterAll, describe, expect, it } from "vitest";
import { buildFollowFeed, monthLabel } from "./follows";
import { todayIso } from "./utils";
import type { PersonCredit } from "./types";

afterAll(() => {
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

const title = (id: number, date: string): PersonCredit => ({
  kind: "cast", mediaType: "movie", id, title: `T${id}`, posterPath: null, date, genreIds: [], adult: false, character: "Hero",
});

describe("follow feed dates in New York", () => {
  // 23:30 on Friday Dec 4 in New York is already Saturday Dec 5 in UTC.
  const evening = new Date("2026-12-04T23:30:00-05:00");

  it("really runs in New York (otherwise the checks below prove nothing)", () => {
    expect(evening.getDate()).toBe(4);
    expect(evening.getUTCDate()).toBe(5);
  });

  it("buckets by the UTC date: a title dated today is coming soon, the 60-day edge is a UTC day", () => {
    const person = { personId: 1, name: "A", knownForDepartment: "Acting" };
    const credits = [title(1, "2026-12-04"), title(2, "2026-12-05"), title(3, "2026-10-06"), title(4, "2026-10-05")];
    const { recent, soon } = buildFollowFeed([{ person, credits }], new Set(), todayIso(evening));
    expect(recent.map((i) => i.id)).toEqual([1, 3]);
    expect(soon.map((i) => i.id)).toEqual([2]);
  });

  it("labels a month by the date's own calendar day, not the viewer's", () => {
    expect(monthLabel("2026-12-01")).toBe("December 2026");
    expect(monthLabel("2026-12-01", "ar")).toBe("ديسمبر 2026");
  });
});
