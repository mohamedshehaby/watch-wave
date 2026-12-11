// The upcoming rules compare UTC dates; this file runs them in a zone west of UTC to prove the
// machine's own zone never leaks in. Set before any Date is used (the imports below create none).
const zoneBefore = process.env.TZ;
process.env.TZ = "America/New_York";

import { afterAll, describe, expect, it } from "vitest";
import { airDateLabel, isNewEpisode } from "./upcoming";
import { todayIso } from "./utils";

afterAll(() => {
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe("upcoming dates in New York", () => {
  // 23:30 on Friday Dec 4 in New York is already Saturday Dec 5 in UTC.
  const evening = new Date("2026-12-04T23:30:00-05:00");

  it("really runs in New York (otherwise the checks below prove nothing)", () => {
    expect(evening.getDate()).toBe(4);
    expect(evening.getUTCDate()).toBe(5);
  });

  it("takes today from the UTC date and marks only episodes dated before it", () => {
    const today = todayIso(evening);
    expect(today).toBe("2026-12-05");
    const lastWatch = new Date("2026-12-01T12:00:00Z");
    expect(isNewEpisode("2026-12-05", lastWatch, today)).toBe(false);
    expect(isNewEpisode("2026-12-04", lastWatch, today)).toBe(true);
  });

  it("reads the last watch by its UTC date too", () => {
    // 03:00 UTC on Dec 4 is still Dec 3 (22:00) in New York; the UTC day, Dec 4, is the one that counts.
    const lastWatch = new Date("2026-12-04T03:00:00Z");
    expect(lastWatch.getDate()).toBe(3);
    expect(isNewEpisode("2026-12-04", lastWatch, "2026-12-05")).toBe(false);
    expect(isNewEpisode("2026-12-05", lastWatch, "2026-12-06")).toBe(true);
  });

  it("labels an air date with its own calendar day, not the viewer's", () => {
    expect(airDateLabel("2026-12-05", "en")).toBe("Sat, Dec 5");
  });
});
