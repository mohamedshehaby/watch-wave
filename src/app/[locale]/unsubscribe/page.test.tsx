import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({
  unsubscribe: vi.fn(),
  db: { userPreferences: { updateMany: vi.fn(), update: vi.fn(), upsert: vi.fn(), findUnique: vi.fn() }, user: { findUnique: vi.fn() } },
}));
vi.mock("@/lib/actions/unsubscribe", () => ({ unsubscribeNewEpisodes: m.unsubscribe }));
vi.mock("@/lib/db", () => ({ default: m.db }));

import { unsubscribeSignature } from "@/lib/unsubscribeLink";
import UnsubscribePage, { generateMetadata } from "./page";

const USER = "cku1p2x3y0000abcd1234efgh";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
});
afterEach(() => vi.unstubAllEnvs());

describe("/unsubscribe", () => {
  it("opening a valid link shows the one button and changes nothing: no action, no database call", async () => {
    render(await UnsubscribePage({ searchParams: Promise.resolve({ u: USER, s: unsubscribeSignature(USER)! }) }));
    expect(screen.getByRole("heading", { level: 1, name: "New-episode emails" })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Stop these emails" })).toBeInTheDocument();
    expect(m.unsubscribe).not.toHaveBeenCalled();
    for (const table of Object.values(m.db)) for (const call of Object.values(table)) expect(call).not.toHaveBeenCalled();
  });

  it.each([
    [{}],
    [{ u: USER }],
    [{ u: USER, s: "A".repeat(43) }],
    [{ u: "cku1p2x3y0000abcd1234efgi", s: "" }],
    [{ u: [USER, USER], s: "" }],
    [{ u: USER, s: ["", ""] }],
  ])("shows the same generic page, with no button, for %j", async (params) => {
    // "" stands for a signature that is valid, but for USER and as one string.
    const signature = unsubscribeSignature(USER)!;
    const fill = (value: string | string[] | undefined) =>
      Array.isArray(value) ? value.map((v) => v || signature) : value === "" ? signature : value;
    render(await UnsubscribePage({ searchParams: Promise.resolve({ u: fill((params as { u?: string }).u), s: fill((params as { s?: string }).s) }) }));
    expect(screen.getByRole("heading", { level: 1, name: "New-episode emails" })).toBeInTheDocument();
    expect(screen.getByText(/This link does not work\./)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Open your preferences" }).getAttribute("href")).toBe("/profiles#preferences");
  });

  it("names the switch, as labelled on the account page, where it says how to turn the emails off", async () => {
    render(await UnsubscribePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/This link does not work\./).textContent).toContain("“Email me when a new episode airs”");
  });

  it("is kept out of indexes and sends no referrer to other sites, under a translated title", async () => {
    const metadata = await generateMetadata();
    expect(metadata.robots).toEqual({ index: false, follow: false });
    // Not no-referrer, which would make the form's plain post carry `Origin: null` (see the page).
    expect(metadata.referrer).toBe("same-origin");
    expect(metadata.title).toBe("New-episode emails | Watch Wave");
  });
});
