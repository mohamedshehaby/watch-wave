import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CapNoteLine from "@/features/stats/CapNoteLine";
import GenreBars from "@/features/stats/GenreBars";
import MonthBars from "@/features/stats/MonthBars";
import RatingHistogram from "@/features/stats/RatingHistogram";
import { ratingHistogram } from "@/lib/stats";

const cells = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

describe("GenreBars", () => {
  const genres = [
    { name: "Drama", count: 3 },
    { name: "Crime", count: 2 },
    { name: "Action", count: 1 },
    { name: "Western", count: 1 },
  ];

  it("draws one bar per genre with a one-sentence summary and a table for screen readers", () => {
    render(<GenreBars genres={genres} titles={4} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Favorite genres by titles: Drama 3, Crime 2, Action 1, and 1 more.",
    );
    expect(cells(screen.getByRole("table", { name: "Titles per genre" }))).toEqual([
      "Drama3",
      "Crime2",
      "Action1",
      "Western1",
    ]);
  });

  it("shows the numbers as text below two titles", () => {
    render(<GenreBars genres={[{ name: "Drama", count: 1 }, { name: "Crime", count: 1 }]} titles={1} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Drama (1), Crime (1)")).toBeTruthy();
  });
});

describe("RatingHistogram", () => {
  it("has ten bins, empty ones included, the mean as text and a table for screen readers", () => {
    const { container } = render(<RatingHistogram histogram={ratingHistogram([8, 8, 6, 10])} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Your ratings from 1 to 10: most often 8 (2 ratings), average 8.0 across 4 ratings.",
    );
    const table = screen.getByRole("table", { name: "Ratings per score" });
    expect(cells(table)).toEqual(["10", "20", "30", "40", "50", "61", "70", "82", "90", "101"]);
    expect(container.querySelector('[data-rating-bin="8"]')?.getAttribute("data-count")).toBe("2");
    expect(container.querySelectorAll("svg text")).toHaveLength(11); // 10 bin labels + the peak's count
    expect(screen.getByText("Average 8.0 · 4 ratings")).toBeTruthy();
  });

  it("names every most-used score when several tie", () => {
    render(<RatingHistogram histogram={ratingHistogram([7, 7, 8, 8, 9, 9, 10])} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Your ratings from 1 to 10: most often 7, 8 and 9 (2 ratings each), average 8.3 across 7 ratings.",
    );
  });

  it("lists the ratings as text below three, with the same data attributes", () => {
    const { container } = render(<RatingHistogram histogram={ratingHistogram([9, 7])} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.querySelector('[data-rating-bin="9"]')?.getAttribute("data-count")).toBe("1");
    expect(container.querySelector('[data-rating-bin="8"]')).toBeNull();
    expect(screen.getByText("Average 8.0 · 2 ratings")).toBeTruthy();
  });
});

describe("MonthBars", () => {
  const empty = () => Array.from({ length: 12 }, () => ({ episodes: 0, movies: 0 }));

  it("stacks episodes and movies per month with a legend, a summary and a table", () => {
    const months = empty();
    months[0] = { episodes: 4, movies: 1 };
    months[2] = { episodes: 12, movies: 2 };
    render(<MonthBars year={2026} months={months} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Episodes and movies marked in 2026 by month: 2 active months, busiest March with 12 episodes and 2 movies.",
    );
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Episodes", "Movies"]);
    const table = screen.getByRole("table", { name: "Episodes and movies per month" });
    expect(cells(table)).toHaveLength(12);
    expect(cells(table).slice(0, 3)).toEqual(["January41", "February00", "March122"]);
  });

  it("says it in a sentence when only one month has activity", () => {
    const months = empty();
    months[2] = { episodes: 2, movies: 1 };
    render(<MonthBars year={2026} months={months} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("All in March: 2 episodes and 1 movie.")).toBeTruthy();
  });
});

describe("CapNoteLine", () => {
  it("names the caps that left titles out, and renders nothing without one", () => {
    const { container, rerender } = render(<CapNoteLine note={{ movies: 200, shows: 60 }} />);
    expect(container.textContent).toBe("Based on your 200 most recent movies and 60 most recent series.");
    rerender(<CapNoteLine note={{ movies: 200, shows: null }} />);
    expect(container.textContent).toBe("Based on your 200 most recent movies.");
    rerender(<CapNoteLine note={{ movies: null, shows: 60 }} />);
    expect(container.textContent).toBe("Based on your 60 most recent series.");
    rerender(<CapNoteLine note={null} />);
    expect(container.textContent).toBe("");
  });
});
