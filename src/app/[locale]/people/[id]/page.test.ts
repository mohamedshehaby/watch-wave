import { describe, expect, it, vi } from "vitest";

const { getPerson } = vi.hoisted(() => ({ getPerson: vi.fn() }));
vi.mock("@/lib/tmdb/people", () => ({ getPerson }));
vi.mock("@/features/people/PersonView", () => ({ default: () => null }));
// The canonical is only emitted once Arabic is released.
vi.mock("@/i18n/release", () => ({ ARABIC_RELEASED: true }));

import { generateMetadata } from "./page";

describe("/people/[id] metadata", () => {
  it("builds the canonical from TMDB's id, not the raw URL segment", async () => {
    getPerson.mockResolvedValue({ id: 287, name: "Brad Pitt", biography: "" });
    const meta = await generateMetadata({ params: Promise.resolve({ id: "0287" }) });
    expect(getPerson).toHaveBeenCalledWith("0287");
    expect(String(meta.alternates?.canonical)).toMatch(/\/people\/287$/);
  });
});
