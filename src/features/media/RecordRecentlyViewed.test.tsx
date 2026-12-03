import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import RecordRecentlyViewed from "@/features/media/RecordRecentlyViewed";
import { pickSummary, readRecent } from "@/lib/recent";
import { RECENT_KEY, type MediaSummary } from "@/lib/types";

const { mockUseCurrentUser, mockRecordRecentView, mockQueryClient } = vi.hoisted(() => ({
  mockUseCurrentUser: vi.fn(),
  mockRecordRecentView: vi.fn(),
  mockQueryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: mockUseCurrentUser }));
vi.mock("@/lib/actions/recentViews", () => ({ recordRecentView: mockRecordRecentView }));
vi.mock("@tanstack/react-query", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => mockQueryClient,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockUseCurrentUser.mockReturnValue({ user: null, isLoading: false, error: null });
  mockRecordRecentView.mockResolvedValue({ ok: true });
});
const signedIn = () =>
  mockUseCurrentUser.mockReturnValue({ user: { id: "user1" }, isLoading: false, error: null });

const media = (over: Partial<MediaSummary> = {}): MediaSummary => ({
  mediaType: "movie", id: 42, title: "Test Movie", overview: "", posterPath: null,
  backdropPath: "/b.jpg", releaseDate: "2024-05-01", rating: 7.5, genres: ["Action"], ...over,
});

describe("RecordRecentlyViewed", () => {
  it("renders nothing", () => {
    window.localStorage.clear();
    const { container } = render(<RecordRecentlyViewed media={media()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("records the media on mount", () => {
    window.localStorage.clear();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent().map((r) => r.id)).toEqual([7]);
  });

  it("does not re-record on a re-render with the same media", () => {
    window.localStorage.clear();
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    const first = readRecent()[0].viewedAt;
    // A new object with identical identity fields must not restart the effect.
    rerender(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toHaveLength(1);
    expect(readRecent()[0].viewedAt).toBe(first);
  });

  it("records the new media when the key changes on re-render", () => {
    window.localStorage.clear();
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7, title: "First" })} />);
    expect(readRecent().map((r) => r.id)).toEqual([7]);
    // A genuinely new page view (different mediaType:id) must record the new
    // media, not a stale value captured before the ref-update effect ran.
    // This guards the effect declaration order: the deps-less ref-update
    // effect must run before the keyed record effect within the same commit.
    rerender(<RecordRecentlyViewed media={media({ id: 42, title: "Second" })} />);
    expect(readRecent().map((r) => r.id)).toEqual([42, 7]);
    expect(readRecent()[0].title).toBe("Second");
  });

  it("never throws when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => render(<RecordRecentlyViewed media={media()} />)).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("RecordRecentlyViewed — session", () => {
  it("signed out: writes local storage and never calls the action", () => {
    window.localStorage.clear();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent().map((r) => r.id)).toEqual([7]);
    expect(mockRecordRecentView).not.toHaveBeenCalled();
  });

  it("signed in: calls the action with the picked summary and writes nothing locally", () => {
    window.localStorage.clear();
    signedIn();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(mockRecordRecentView).toHaveBeenCalledTimes(1);
    expect(mockRecordRecentView).toHaveBeenCalledWith(pickSummary(media({ id: 7 })));
    expect(window.localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it("signed in: leaves existing local entries untouched", () => {
    window.localStorage.clear();
    const seeded = JSON.stringify([{ ...pickSummary(media({ id: 1 })), viewedAt: "2024-01-01T00:00:00.000Z" }]);
    window.localStorage.setItem(RECENT_KEY, seeded);
    signedIn();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(window.localStorage.getItem(RECENT_KEY)).toBe(seeded);
  });

  it("signed in: invalidates the recent-views query once the action resolves", async () => {
    signedIn();
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    await waitFor(() =>
      expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["recentViews"] }),
    );
  });

  it("signed in: an unauthenticated answer does not invalidate", async () => {
    signedIn();
    mockRecordRecentView.mockResolvedValue({ error: "unauthenticated" });
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    await waitFor(() => expect(mockRecordRecentView).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(mockQueryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it("signed in: does not call the action again on a re-render with the same media", () => {
    signedIn();
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    rerender(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(mockRecordRecentView).toHaveBeenCalledTimes(1);
  });

  it("signed in: a rejected action neither throws nor falls back to local storage", async () => {
    window.localStorage.clear();
    signedIn();
    mockRecordRecentView.mockRejectedValue(new Error("db"));
    expect(() => render(<RecordRecentlyViewed media={media({ id: 7 })} />)).not.toThrow();
    await waitFor(() => expect(mockRecordRecentView).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(window.localStorage.getItem(RECENT_KEY)).toBeNull();
    expect(mockQueryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it("while the session is loading: writes nowhere, then records once it resolves signed out", () => {
    window.localStorage.clear();
    mockUseCurrentUser.mockReturnValue({ user: undefined, isLoading: true, error: null });
    const { rerender } = render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toEqual([]);
    expect(mockRecordRecentView).not.toHaveBeenCalled();
    mockUseCurrentUser.mockReturnValue({ user: null, isLoading: false, error: null });
    rerender(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toHaveLength(1);
  });

  it("when the session lookup fails: writes nowhere", () => {
    window.localStorage.clear();
    mockUseCurrentUser.mockReturnValue({ user: undefined, isLoading: false, error: new Error("x") });
    render(<RecordRecentlyViewed media={media({ id: 7 })} />);
    expect(readRecent()).toEqual([]);
    expect(mockRecordRecentView).not.toHaveBeenCalled();
  });
});
