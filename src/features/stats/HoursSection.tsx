import React from "react";
import EstimateMark from "@/features/stats/EstimateMark";
import StatTile from "@/features/stats/StatTile";
import {
  computeHours,
  estimateNote,
  formatCount,
  missingNote,
  plural,
  splitHours,
  type FetchPlan,
  type Hours,
  type StatsRows,
} from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

type Props = { rows: StatsRows; plan: FetchPlan; details: Promise<StatsDetails> };

// Optional section: a TMDB failure drops the tile (and its note), never the page.
async function hoursFor({ rows, plan, details }: Props, warn: boolean): Promise<Hours | null> {
  try {
    return computeHours(rows, plan, await details);
  } catch (error) {
    if (warn) console.warn("stats hours unavailable", error);
    return null;
  }
}

export async function HoursTile(props: Props) {
  const hours = await hoursFor(props, true);
  if (!hours) return null;
  const { hours: whole, days } = splitHours(hours.minutes);
  const note = estimateNote(hours);
  return (
    <StatTile
      stat="hours"
      value={whole}
      estimated={note !== null}
      label="Hours watched"
      display={
        <>
          {note && <EstimateMark note={note} />}
          {formatCount(whole)} h
        </>
      }
    >
      {days !== null && <span className="text-xs text-muted">{plural(days, "day")}</span>}
    </StatTile>
  );
}

/** The muted "had no runtime" line under the tiles. Quiet on failure: HoursTile already warned. */
export async function HoursNote(props: Props) {
  const hours = await hoursFor(props, false);
  const note = hours && missingNote(hours);
  return note ? <p className="text-sm text-muted">{note}</p> : null;
}
