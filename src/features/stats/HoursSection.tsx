import React from "react";
import EstimateMark from "@/features/stats/EstimateMark";
import StatTile from "@/features/stats/StatTile";
import {
  computeHours,
  formatCount,
  hoursNotes,
  plural,
  splitHours,
  type FetchPlan,
  type Hours,
  type StatsRows,
} from "@/lib/stats";
import type { StatsDetails } from "@/lib/tmdb/statsDetails";

type Props = { rows: StatsRows; plan: FetchPlan; details: Promise<StatsDetails> };

// Optional section: a failure drops the tile (and its note), never the page. mapSettled drops failed lookups
// (warning once each) rather than throwing, so "nothing counted and something failed" is checked here: no tile
// rather than a false "0 h".
async function hoursFor({ rows, plan, details }: Props, warn: boolean): Promise<Hours | null> {
  try {
    const hours = computeHours(rows, plan, await details);
    return hours.minutes === 0 && hours.failedMovies + hours.failedEpisodes > 0 ? null : hours;
  } catch (error) {
    if (warn) console.warn("stats hours unavailable", error);
    return null;
  }
}

export async function HoursTile(props: Props) {
  const hours = await hoursFor(props, true);
  if (!hours) return null;
  const { hours: whole, days } = splitHours(hours.minutes);
  const { approx } = hoursNotes(hours);
  return (
    <StatTile
      stat="hours"
      value={whole}
      estimated={approx !== null}
      label="Hours watched"
      display={
        <>
          {approx && <EstimateMark note={approx} />}
          {formatCount(whole)} h
        </>
      }
    >
      {days !== null && <span className="text-xs text-muted">{plural(days, "day")}</span>}
    </StatTile>
  );
}

/**
 * The muted line under the tiles: the "~" explanation again as text (a tooltip is out of reach on touch),
 * then the rows TMDB had no runtime for.
 */
export async function HoursNote(props: Props) {
  const hours = await hoursFor(props, false);
  const line = hours && hoursNotes(hours).line;
  return line ? <p className="text-sm text-muted">{line}</p> : null;
}
