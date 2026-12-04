import React from "react";
import { GENRE_CHART_MIN, formatCount, plural } from "@/lib/stats";

type Genre = { name: string; count: number };

/** Titles per genre as horizontal bars, ranked; below GENRE_CHART_MIN titles the numbers as text. */
export default function GenreBars({ genres, titles }: { genres: Genre[]; titles: number }) {
  if (titles < GENRE_CHART_MIN) {
    return <p className="text-white/80">{genres.map((g) => `${g.name} (${formatCount(g.count)})`).join(", ")}</p>;
  }

  const max = Math.max(...genres.map((g) => g.count));
  const named = genres.slice(0, 3).map((g) => `${g.name} ${formatCount(g.count)}`);
  const more = genres.length - named.length;
  const summary = `Favorite genres by titles: ${named.join(", ")}${more ? `, and ${more} more` : ""}.`;

  return (
    <>
      {/* role="img" makes the bars one picture for assistive tech; the table below carries the numbers. */}
      <div role="img" aria-label={summary}>
        <ul className="flex flex-col gap-2">
          {genres.map((g) => (
            <li
              key={g.name}
              title={`${g.name}: ${plural(g.count, "title")}`}
              className="grid grid-cols-[7rem_1fr] items-center gap-3 text-sm"
            >
              <span className="truncate text-white/80">{g.name}</span>
              <span className="flex items-center gap-2">
                {/* Bars scale into the width left after the value label, so the longest one still fits. */}
                <span
                  className="h-4 min-w-[2px] rounded-r-[4px] bg-accent"
                  style={{ width: `calc((100% - 3rem) * ${g.count / max})` }}
                />
                <span className="tabular-nums text-white">{formatCount(g.count)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <table className="sr-only">
        <caption>Titles per genre</caption>
        <thead>
          <tr>
            <th scope="col">Genre</th>
            <th scope="col">Titles</th>
          </tr>
        </thead>
        <tbody>
          {genres.map((g) => (
            <tr key={g.name}>
              <th scope="row">{g.name}</th>
              <td>{g.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
