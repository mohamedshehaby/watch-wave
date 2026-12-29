import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCurrentUserId, mockFind, mockUpsert, mockMovieGenres, mockTvGenres } = vi.hoisted(() => ({
  mockCurrentUserId: vi.fn(),
  mockFind: vi.fn(),
  mockUpsert: vi.fn(),
  mockMovieGenres: vi.fn(),
  mockTvGenres: vi.fn(),
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: mockCurrentUserId }));
vi.mock("@/lib/db", () => ({ default: { userPreferences: { findUnique: mockFind, upsert: mockUpsert } } }));
vi.mock("@/lib/tmdb/genres", () => ({ getMovieGenres: mockMovieGenres, getTvGenres: mockTvGenres }));

import { getPreferences, getSignInLanding, setPreferences } from "@/lib/actions/preferences";
import { DEFAULT_PREFERENCES, type Preferences, type PreferencesInput } from "@/lib/preferences";

const select = {
  language: true, startPage: true, movieGenreIds: true, tvGenreIds: true, hideSpoilers: true, emailNewEpisodes: true,
};
const saved: Preferences = {
  language: "ar", startPage: "upcoming", movieGenreIds: [18, 28], tvGenreIds: [35], hideSpoilers: true, emailNewEpisodes: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  mockCurrentUserId.mockResolvedValue("user1");
  mockMovieGenres.mockResolvedValue([{ id: 18, name: "Drama" }, { id: 28, name: "Action" }]);
  mockTvGenres.mockResolvedValue([{ id: 35, name: "Comedy" }]);
  // A first save: the row is what was sent, plus the column's default for an email switch that was not.
  mockUpsert.mockImplementation(async ({ create }: { create: object }) => ({ emailNewEpisodes: false, ...create }));
});

describe("getPreferences", () => {
  it("answers the defaults signed out, without a query", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(mockFind).not.toHaveBeenCalled();
  });

  it("answers the defaults for a user with no row", async () => {
    mockFind.mockResolvedValue(null);
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("reads only the session user's row, by name", async () => {
    mockFind.mockResolvedValue(saved);
    expect(await getPreferences()).toEqual(saved);
    expect(mockFind).toHaveBeenCalledWith({ where: { userId: "user1" }, select });
  });
});

describe("getSignInLanding", () => {
  it("answers the language and start page only", async () => {
    mockFind.mockResolvedValue(saved);
    expect(await getSignInLanding()).toEqual({ language: "ar", startPage: "upcoming" });
  });

  it("answers the defaults signed out", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await getSignInLanding()).toEqual({ language: null, startPage: "home" });
  });
});

describe("setPreferences", () => {
  it.each([
    ["an unknown start page", { ...saved, startPage: "stats" }],
    ["an unknown language", { ...saved, language: "fr" }],
    ["eleven genres", { ...saved, movieGenreIds: Array.from({ length: 11 }, (_, i) => i + 1) }],
    ["a negative id", { ...saved, tvGenreIds: [-1] }],
    ["a null email switch", { ...saved, emailNewEpisodes: null }],
    ["nothing", undefined],
  ])("answers invalid for %s before the session, TMDB or the database", async (_name, input) => {
    expect(await setPreferences(input as Preferences)).toEqual({ error: "invalid" });
    expect(mockCurrentUserId).not.toHaveBeenCalled();
    expect(mockMovieGenres).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("answers unauthenticated signed out, before TMDB or the database", async () => {
    mockCurrentUserId.mockResolvedValue(null);
    expect(await setPreferences(saved)).toEqual({ error: "unauthenticated" });
    expect(mockMovieGenres).not.toHaveBeenCalled();
    expect(mockTvGenres).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("upserts the session user's row, ids deduped and sorted, and reads it back by name", async () => {
    const result = await setPreferences({ ...saved, movieGenreIds: [28, 18, 28] });
    expect(result).toEqual(saved);
    expect(mockUpsert).toHaveBeenCalledWith({
      where: { userId: "user1" }, create: { userId: "user1", ...saved }, update: saved, select,
    });
  });

  it("answers the row as it is stored, not what was sent", async () => {
    mockUpsert.mockResolvedValue({ ...saved, startPage: "watchlist", emailNewEpisodes: false, userId: "user1", updatedAt: new Date() });
    expect(await setPreferences(saved)).toEqual({ ...saved, startPage: "watchlist", emailNewEpisodes: false });
  });

  it("drops ids TMDB's catalogue for that type does not list", async () => {
    // 35 is a TV genre here, 18 a movie genre: each is checked against its own catalogue.
    const result = await setPreferences({ ...saved, movieGenreIds: [18, 35, 999], tvGenreIds: [18, 35] });
    expect(result).toMatchObject({ movieGenreIds: [18], tvGenreIds: [35] });
    expect(mockUpsert.mock.calls[0][0].update).toMatchObject({ movieGenreIds: [18], tvGenreIds: [35] });
  });

  it("keeps the ids as sent when TMDB cannot be asked, rather than refusing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockMovieGenres.mockRejectedValue(new Error("upstream down"));
    const result = await setPreferences({ ...saved, movieGenreIds: [18, 999] });
    expect(result).toMatchObject({ movieGenreIds: [18, 999], tvGenreIds: [35] });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("does not ask TMDB about a type with no genres", async () => {
    await setPreferences({ ...DEFAULT_PREFERENCES, hideSpoilers: true });
    expect(mockMovieGenres).not.toHaveBeenCalled();
    expect(mockTvGenres).not.toHaveBeenCalled();
    expect(mockUpsert).toHaveBeenCalledTimes(1);
  });

  it("lets a database failure throw (the form shows the save-failed toast)", async () => {
    mockUpsert.mockRejectedValue(new Error("db down"));
    await expect(setPreferences(saved)).rejects.toThrow("db down");
  });
});

// The unsubscribe link writes this column too (src/lib/actions/unsubscribe.ts), so the form sends it only
// when the user moved the switch, and a save without it must not touch it.
describe("setPreferences and the email switch", () => {
  const unsent: PreferencesInput = {
    language: "ar", startPage: "upcoming", movieGenreIds: [18, 28], tvGenreIds: [35], hideSpoilers: true,
  };
  const written = () => mockUpsert.mock.calls[0][0] as { create: object; update: object };

  it.each([[true], [false]])("writes %j when the form sends it", async (emailNewEpisodes) => {
    expect(await setPreferences({ ...unsent, emailNewEpisodes })).toMatchObject({ emailNewEpisodes });
    expect(written().update).toHaveProperty("emailNewEpisodes", emailNewEpisodes);
    expect(written().create).toHaveProperty("emailNewEpisodes", emailNewEpisodes);
  });

  it("leaves it alone when the form does not: saving another field after an unsubscribe keeps the email off", async () => {
    // The link's button turned the column off after the form was opened; the upsert answers the row as stored.
    mockUpsert.mockResolvedValue({ ...unsent, startPage: "home", emailNewEpisodes: false });
    const result = await setPreferences({ ...unsent, startPage: "home" });
    // No key at all: an existing row keeps its value, and a new row gets the column's default (off).
    expect(written().update).not.toHaveProperty("emailNewEpisodes");
    expect(written().create).not.toHaveProperty("emailNewEpisodes");
    expect(written().update).toEqual({ ...unsent, startPage: "home" });
    // The form adopts this, so its switch shows off from then on.
    expect(result).toEqual({ ...unsent, startPage: "home", emailNewEpisodes: false });
  });

  it("reads an explicit undefined as not sent", async () => {
    await setPreferences({ ...unsent, emailNewEpisodes: undefined });
    expect(written().update).not.toHaveProperty("emailNewEpisodes");
    expect(written().create).not.toHaveProperty("emailNewEpisodes");
  });
});
