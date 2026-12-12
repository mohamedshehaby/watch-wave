import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { buildMetadata } from "@/lib/metadata";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: { customList: { findUnique } } }));
vi.mock("@/lib/auth/currentUserId", () => ({ currentUserId: vi.fn() }));
vi.mock("@/features/lists/SharedListView", () => ({
  default: ({ token, page }: { token: string; page: number }) => <div data-testid="view">{`${token}:${page}`}</div>,
}));

import SharedListPage, { dynamic, generateMetadata } from "./page";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";
const meta = (token: string) => generateMetadata({ params: Promise.resolve({ token }) });
const hidden = { robots: { index: false, follow: false }, referrer: "no-referrer" };
const generic = { ...buildMetadata({ title: "Shared list", locale: "en" }), ...hidden };

beforeEach(() => vi.clearAllMocks());

describe("/l/[token] metadata", () => {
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

  it("previews the list's name, size and newest poster, and is still noindex", async () => {
    findUnique.mockResolvedValue({ name: "Weekend picks", _count: { items: 2 }, items: [{ posterPath: "/p.jpg" }] });
    const result = await meta(TOKEN);
    expect(result).toEqual({
      ...buildMetadata({ title: "Weekend picks", description: "A list on Watch Wave · 2 titles", image: "/p.jpg", locale: "en" }),
      ...hidden,
    });
    expect(result.title).toBe("Weekend picks | Watch Wave");
    expect(result.openGraph?.images).toEqual([{ url: "https://image.tmdb.org/t/p/w780/p.jpg" }]);
  });

  it("says 1 title, and falls back to no image for a list without a poster", async () => {
    findUnique.mockResolvedValue({ name: "Solo", _count: { items: 1 }, items: [{ posterPath: null }] });
    const result = await meta(TOKEN);
    expect(result.description).toBe("A list on Watch Wave · 1 title");
    expect(result.openGraph?.images).toBeUndefined();
  });
});

describe("/l/[token] page", () => {
  it("is rendered per request, so turning sharing off 404s the link at once", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("hands the token and the parsed page to the view", async () => {
    render(await SharedListPage({ params: Promise.resolve({ token: TOKEN }), searchParams: Promise.resolve({ page: "3" }) }));
    expect(screen.getByTestId("view")).toHaveTextContent(`${TOKEN}:3`);
  });

  it("treats a bad page as page 1", async () => {
    render(await SharedListPage({ params: Promise.resolve({ token: TOKEN }), searchParams: Promise.resolve({ page: "abc" }) }));
    expect(screen.getByTestId("view")).toHaveTextContent(`${TOKEN}:1`);
  });
});
