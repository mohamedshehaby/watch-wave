import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { buildMetadata } from "@/lib/metadata";

const { findUnique, empty } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  empty: { count: vi.fn(async () => 0), findMany: vi.fn(async (): Promise<unknown[]> => []) },
}));
vi.mock("@/lib/db", () => ({
  default: { publicProfile: { findUnique }, watchStatus: empty, episodeWatch: empty, rating: empty },
}));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: vi.fn(async () => null) }));
vi.mock("@/features/profiles/PublicProfileView", () => ({
  default: ({ token }: { token: string }) => <div data-testid="view">{token}</div>,
}));

import PublicProfilePage, { dynamic, generateMetadata } from "./page";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const meta = (token: string) => generateMetadata({ params: Promise.resolve({ token }) });
const hidden = { robots: { index: false, follow: false }, referrer: "no-referrer" };
const generic = { ...buildMetadata({ title: "Profile", locale: "en" }), ...hidden };

beforeEach(() => vi.clearAllMocks());

describe("/u/[token] metadata", () => {
  it.each(["x", TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}/`])(
    "is generic, noindex and no-referrer for the malformed token %j, without a query",
    async (token) => {
      await expect(meta(token)).resolves.toEqual(generic);
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it("is generic for an unknown or revoked token", async () => {
    findUnique.mockResolvedValue(null);
    await expect(meta(TOKEN)).resolves.toEqual(generic);
  });

  it("never throws: a database error falls back to the generic metadata and warns", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    findUnique.mockRejectedValue(new Error("db down"));
    await expect(meta(TOKEN)).resolves.toEqual(generic);
    expect(warn).toHaveBeenCalled();
  });

  it("previews the name and the top-rated poster, and is still noindex", async () => {
    findUnique.mockResolvedValue({ userId: "u1", user: { name: "Dana" } });
    empty.findMany.mockResolvedValueOnce([{ mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/m.jpg", value: 10 }]);
    const result = await meta(TOKEN);
    expect(result).toEqual({
      ...buildMetadata({ title: "Picks by Dana", description: "A profile on Watch Wave", image: "/m.jpg", locale: "en" }),
      ...hidden,
    });
    expect(result.title).toBe("Picks by Dana | Watch Wave");
  });
});

describe("/u/[token] page", () => {
  it("is rendered per request, so turning the profile off 404s the link at once", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("hands the token to the view", async () => {
    render(await PublicProfilePage({ params: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByTestId("view")).toHaveTextContent(TOKEN);
  });
});
