import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import FollowingView from "@/features/following/FollowingView";
import type { FollowedPerson } from "@/lib/follows";

const m = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getFollowedPeople: vi.fn(),
  getWatchedKeys: vi.fn(),
  feed: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock("@/lib/actions/follows", () => ({ getFollowedPeople: m.getFollowedPeople }));
vi.mock("@/lib/actions/watchStatus", () => ({ getWatchedKeys: m.getWatchedKeys }));
// The feed is an async Server Component with its own tests; here it reports its props, or plays a
// TMDB outage, which FollowFeed answers with this message rather than a throw.
vi.mock("@/features/following/FollowFeed", () => ({
  default: (p: { people: FollowedPerson[]; watched: string[] }) => m.feed(p),
}));
vi.mock("@/features/following/FollowButton", () => ({
  default: (p: FollowedPerson & { initialFollowing?: boolean; refreshOnSave?: boolean }) => (
    <button type="button" data-props={JSON.stringify(p)}>{`Following ${p.name}. Unfollow`}</button>
  ),
}));

const person = (personId: number, name = `Person ${personId}`, knownForDepartment: string | null = "Acting"): FollowedPerson => ({
  personId, name, profilePath: null, knownForDepartment,
});
const BRAD: FollowedPerson = { personId: 287, name: "Brad Pitt", profilePath: "/b.jpg", knownForDepartment: "Acting" };
const NOLAN = person(525, "Christopher Nolan", "Directing");

beforeEach(() => {
  vi.clearAllMocks();
  m.getCurrentUser.mockResolvedValue({ id: "u1" });
  m.getFollowedPeople.mockResolvedValue([BRAD, NOLAN]);
  m.getWatchedKeys.mockResolvedValue(["movie:1"]);
  m.feed.mockReturnValue(<div data-testid="feed" />);
});

describe("FollowingView", () => {
  it("redirects to /auth signed out before reading anything", async () => {
    m.getCurrentUser.mockResolvedValue(null);
    await expect(FollowingView()).rejects.toThrow("REDIRECT:/auth");
    expect(m.getFollowedPeople).not.toHaveBeenCalled();
    expect(m.getWatchedKeys).not.toHaveBeenCalled();
  });

  it("with no follows shows how to follow someone, and no feed or list", async () => {
    m.getFollowedPeople.mockResolvedValue([]);
    render(await FollowingView());
    expect(screen.getByRole("heading", { level: 1, name: "Following" })).toBeInTheDocument();
    expect(screen.getByText("You're not following anyone yet.")).toBeInTheDocument();
    expect(
      screen.getByText("Follow actors, directors and writers from their page to see their new and upcoming titles here."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse people" })).toHaveAttribute("href", "/people");
    expect(screen.getByRole("link", { name: "Trending people" })).toHaveAttribute("href", "/trending?type=person");
    expect(m.feed).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });

  it("renders the feed, then the people you follow, newest first, each with a name link and a Following button", async () => {
    render(await FollowingView());
    expect(m.feed).toHaveBeenCalledWith({ people: [BRAD, NOLAN], watched: ["movie:1"] });
    const list = screen.getByRole("heading", { level: 2, name: "People you follow (2)" });
    expect(screen.getByTestId("feed").compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => within(li).getByRole("link").getAttribute("href"))).toEqual(["/people/287", "/people/525"]);
    expect(items[0]).toHaveTextContent("Brad Pitt");
    expect(items[0]).toHaveTextContent("Acting");
    expect(items[1]).toHaveTextContent("CN"); // avatar initials (no photo)
    // The avatar is decorative: the name link right beside it already says who this is.
    expect(items[1].querySelector('[aria-hidden="true"]')).toHaveTextContent("CN");
    expect(items[1]).toHaveTextContent("Directing");
    const button = within(items[0]).getByRole("button", { name: "Following Brad Pitt. Unfollow" });
    expect(JSON.parse(button.getAttribute("data-props")!)).toEqual({ ...BRAD, initialFollowing: true, refreshOnSave: false });
    expect(button.closest("a")).toBeNull();
    expect(screen.queryByText(/^Showing titles from/)).not.toBeInTheDocument();
  });

  it("feeds titles from the 50 most recently followed and says so, while listing everyone", async () => {
    const people = Array.from({ length: 51 }, (_, i) => person(i + 1));
    m.getFollowedPeople.mockResolvedValue(people);
    render(await FollowingView());
    expect(m.feed).toHaveBeenCalledWith({ people: people.slice(0, 50), watched: ["movie:1"] });
    const note = screen.getByText("Showing titles from the 50 people you followed most recently.");
    const list = screen.getByRole("heading", { level: 2, name: "People you follow (51)" });
    expect(note.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(51);
  });

  it("keeps the people list, and unfollowing, when the feed could not load", async () => {
    m.feed.mockReturnValue(<p>Could not load new releases right now.</p>);
    render(await FollowingView());
    expect(screen.getByText("Could not load new releases right now.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "People you follow (2)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Following Christopher Nolan. Unfollow" })).toBeInTheDocument();
  });
});
