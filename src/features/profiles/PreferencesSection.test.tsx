import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DEFAULT_PREFERENCES } from "@/lib/preferences";

const m = vi.hoisted(() => ({ prefs: vi.fn(), user: vi.fn(), movieGenres: vi.fn(), tvGenres: vi.fn() }));
vi.mock("@/lib/actions/preferences", () => ({ getPreferences: m.prefs }));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/tmdb/genres", () => ({ getMovieGenres: m.movieGenres, getTvGenres: m.tvGenres }));
vi.mock("@/features/profiles/PreferencesForm", () => ({
  default: (props: { emailVerified: boolean; welcome: boolean }) => (
    <div data-testid="form" data-email-verified={String(props.emailVerified)} data-welcome={String(props.welcome)} />
  ),
}));

import { PreferencesLoader } from "./PreferencesSection";

const at = new Date("2026-12-01T00:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  m.prefs.mockResolvedValue(DEFAULT_PREFERENCES);
  m.movieGenres.mockResolvedValue([]);
  m.tvGenres.mockResolvedValue([]);
});

describe("PreferencesLoader", () => {
  it.each([
    ["a password account that has not confirmed its address", { emailVerified: null, hasPassword: true }, "false"],
    ["a password account that has", { emailVerified: at, hasPassword: true }, "true"],
    ["a provider-only account", { emailVerified: null, hasPassword: false }, "true"],
    ["no session", null, "false"],
  ])("tells the form whether the address may be emailed: %s", async (_name, user, expected) => {
    m.user.mockResolvedValue(user);
    render(await PreferencesLoader({}));
    expect(screen.getByTestId("form")).toHaveAttribute("data-email-verified", expected);
  });

  it("says so, instead of a form, when a read fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    m.user.mockResolvedValue({ emailVerified: at, hasPassword: true });
    m.prefs.mockRejectedValue(new Error("db down"));
    render(await PreferencesLoader({ welcome: true }));
    expect(screen.queryByTestId("form")).toBeNull();
    expect(screen.getByText("Couldn't load your preferences. Try again later.")).toBeInTheDocument();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
