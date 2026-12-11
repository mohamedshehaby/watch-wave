import { groupUpcoming, shift, type FollowedShow, type UpcomingEpisode } from "@/lib/upcoming";
import { todayIso } from "@/lib/utils";

// The calendar feed's file (RFC 5545), built from the same airings /upcoming shows. Pure: the route supplies
// the shows, the watched set, the clock and the link builder. Nothing about the user is ever written here.

export const CALENDAR_NAME = "Watch Wave episodes";
const PRODID = "-//Watch Wave//Upcoming episodes//EN";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const encoder = new TextEncoder();

/** RFC 5545 TEXT: `\`, `;` and `,` escaped, any line break as `\n`, other control characters dropped. */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, "\\n")
    .replace(/[\u0000-\u001f\u007f]/g, "");
}

/** Folds one content line at 75 octets (UTF-8), never inside a character; continuations start with a space. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > 75) {
      out.push(current);
      current = " ";
      octets = 1;
    }
    current += char;
    octets += size;
  }
  out.push(current);
  return out.join("\r\n");
}

/** A real calendar day: `2026-02-30` parses (as March 2) but is not one. */
const isRealDate = (value: string) =>
  ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) && shift(value, 0) === value;

const compact = (isoDate: string) => isoDate.replaceAll("-", "");

/** "Show · S2 E5 — Episode name": one label, the same parts the /upcoming row shows. */
const summary = (e: UpcomingEpisode) =>
  `${e.showTitle} · S${e.seasonNumber} E${e.episodeNumber}${e.name ? ` — ${e.name}` : ""}`;

/**
 * The whole feed: one all-day event per airing /upcoming would show (each show's last and next airing, from
 * 7 days back to 90 ahead, watched episodes left out). All-day because TMDB gives a date and no time. The UID
 * is stable per show, season and episode, so a calendar app updates an event instead of duplicating it.
 */
export function buildCalendar(input: {
  shows: FollowedShow[];
  watchedKeys: Set<string>;
  now: Date;
  /** Absolute link to the episode's page. */
  episodeUrl: (e: UpcomingEpisode) => string;
}): string {
  const { recent, thisWeek, later } = groupUpcoming(input.shows, input.watchedKeys, todayIso(input.now));
  const stamp = `${input.now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(CALENDAR_NAME)}`,
    // A hint only: apps that honour it poll every six hours instead of their own default.
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of [...recent, ...thisWeek, ...later]) {
    // TMDB's date goes into the file unescaped, so anything but a plain date is left out.
    if (!isRealDate(e.airDate)) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:tv-${e.showId}-s${e.seasonNumber}-e${e.episodeNumber}@watch-wave`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.airDate)}`,
      `DTEND;VALUE=DATE:${compact(shift(e.airDate, 1))}`,
      `SUMMARY:${escapeText(summary(e))}`,
      `URL:${input.episodeUrl(e)}`,
      // An air date is not an appointment: it must not mark the day as busy.
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
