import { readFileSync } from "fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  profile: { findUnique: vi.fn() },
  watchStatus: { count: vi.fn(), findMany: vi.fn() },
  episodeWatch: { count: vi.fn() },
  rating: { count: vi.fn(), findMany: vi.fn() },
}));

vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: m.currentUserId }));
vi.mock("@/lib/db", () => ({
  default: { publicProfile: m.profile, watchStatus: m.watchStatus, episodeWatch: m.episodeWatch, rating: m.rating },
}));

import { PROFILE_TOP_MIN, getPublicProfile } from "@/lib/queries/publicProfile";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const MALFORMED = ["", "x", TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}/`, `${TOKEN.slice(1)}=`, undefined as unknown as string];
const dbMocks = () => [m.profile, m.watchStatus, m.episodeWatch, m.rating].flatMap((o) => Object.values(o));
const MOVIE = { mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg" };

beforeEach(() => {
  vi.clearAllMocks();
  m.currentUserId.mockResolvedValue(null);
  m.profile.findUnique.mockResolvedValue({ userId: "owner", user: { name: "Dana" } });
  m.watchStatus.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2);
  m.episodeWatch.count.mockResolvedValue(40);
  m.rating.count.mockResolvedValue(5);
  m.rating.findMany.mockResolvedValue([{ ...MOVIE, value: 10 }]);
  m.watchStatus.findMany.mockResolvedValue([MOVIE]);
});

describe("getPublicProfile (public read)", () => {
  it.each(MALFORMED)("returns null for the malformed token %j without a query or a session read", async (token) => {
    await expect(getPublicProfile(token)).resolves.toBeNull();
    for (const fn of [...dbMocks(), m.currentUserId]) expect(fn).not.toHaveBeenCalled();
  });

  it("returns null for an unknown or revoked token, with no further read", async () => {
    m.profile.findUnique.mockResolvedValue(null);
    await expect(getPublicProfile(TOKEN)).resolves.toBeNull();
    expect(m.rating.findMany).not.toHaveBeenCalled();
    expect(m.currentUserId).not.toHaveBeenCalled();
  });

  it("answers the name, counts and stored titles, and never the owner's id or email", async () => {
    const profile = await getPublicProfile(TOKEN);
    expect(profile).toEqual({
      name: "Dana",
      isOwner: false,
      counts: { movies: 3, series: 2, episodes: 40, ratings: 5 },
      topRated: [{ ...MOVIE, value: 10 }],
      recent: [MOVIE],
    });
    expect(JSON.stringify(profile)).not.toContain("owner");
    expect(m.profile.findUnique).toHaveBeenCalledWith({
      where: { token: TOKEN },
      select: { userId: true, user: { select: { name: true } } },
    });
    const queries = JSON.stringify(dbMocks().flatMap((fn) => (fn as ReturnType<typeof vi.fn>).mock.calls));
    expect(queries).not.toMatch(/email|image|hashedPassword/);
  });

  it("scopes every read by the owner and reads narrow, capped rows", async () => {
    await getPublicProfile(TOKEN);
    const watched = { userId: "owner", status: "WATCHED" };
    expect(m.watchStatus.count).toHaveBeenCalledWith({ where: { ...watched, mediaType: "movie" } });
    expect(m.watchStatus.count).toHaveBeenCalledWith({ where: { ...watched, mediaType: "tv" } });
    expect(m.episodeWatch.count).toHaveBeenCalledWith({ where: { userId: "owner" } });
    expect(m.rating.count).toHaveBeenCalledWith({ where: { userId: "owner" } });
    expect(m.rating.findMany).toHaveBeenCalledWith({
      where: { userId: "owner", value: { gte: 8 } },
      orderBy: [{ value: "desc" }, { updatedAt: "desc" }],
      take: 12,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true, value: true },
    });
    expect(m.watchStatus.findMany).toHaveBeenCalledWith({
      where: watched,
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: { mediaType: true, tmdbId: true, title: true, posterPath: true },
    });
  });

  it("Top rated asks the database for ratings of 8 or more only, so a 7 is excluded", async () => {
    expect(PROFILE_TOP_MIN).toBe(8);
    await getPublicProfile(TOKEN);
    const { where } = m.rating.findMany.mock.calls[0][0];
    expect(where.value).toEqual({ gte: 8 });
    expect(7 >= where.value.gte).toBe(false);
    expect(8 >= where.value.gte).toBe(true);
  });

  it("tells the owner apart from everyone else, by comparison only", async () => {
    m.currentUserId.mockResolvedValue("owner");
    expect((await getPublicProfile(TOKEN))?.isOwner).toBe(true);
    m.watchStatus.count.mockResolvedValue(0);
    m.currentUserId.mockResolvedValue("stranger");
    expect((await getPublicProfile(TOKEN))?.isOwner).toBe(false);
  });

  it("lets a database error through (the page shows its error boundary)", async () => {
    m.profile.findUnique.mockRejectedValue(new Error("db down"));
    await expect(getPublicProfile(TOKEN)).rejects.toThrow("db down");
  });

  it("never calls TMDB: nothing under lib/tmdb is imported", () => {
    const source = readFileSync("src/lib/queries/publicProfile.ts", "utf8");
    expect(source).not.toMatch(/from "@\/lib\/tmdb/);
    expect(source).toMatch(/from "@\/lib\/db"/);
  });
});
