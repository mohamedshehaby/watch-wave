import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FollowButton from "@/features/following/FollowButton";
import { saveFailedToast } from "@/features/common/saveFailedToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { isFollowing, setFollow } from "@/lib/actions/follows";

const { mockDanger, refresh } = vi.hoisted(() => ({ mockDanger: vi.fn(), refresh: vi.fn() }));

vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("@/features/common/saveFailedToast", () => ({ saveFailedToast: vi.fn() }));
vi.mock("@/lib/actions/follows", () => ({ isFollowing: vi.fn(), setFollow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
// Button stays real (React Aria's pending state is what this tests); only the toast is observed.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  return { ...actual, toast: { ...actual.toast, danger: mockDanger } };
});

const props = { personId: 287, name: "Brad Pitt", profilePath: "/p.jpg", knownForDepartment: "Acting" };
const FOLLOW = "Follow Brad Pitt";
const UNFOLLOW = "Following Brad Pitt. Unfollow";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

let client: QueryClient;
const mount = (extra: Partial<Parameters<typeof FollowButton>[0]> = {}) =>
  render(
    <QueryClientProvider client={client}>
      <FollowButton {...props} {...extra} />
    </QueryClientProvider>,
  );
const mockUser = (v: unknown) => vi.mocked(useCurrentUser).mockReturnValue(v as never);

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockUser({ user: { id: "u1" }, isLoading: false, error: null });
  vi.mocked(isFollowing).mockResolvedValue(false);
});

describe("FollowButton", () => {
  it("renders nothing signed out and never reads", () => {
    mockUser({ user: null, isLoading: false, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(isFollowing).not.toHaveBeenCalled();
  });

  it("renders nothing while the user is loading", () => {
    mockUser({ user: undefined, isLoading: true, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(isFollowing).not.toHaveBeenCalled();
  });

  it("renders nothing until the state loads, then names the action, with no aria-pressed", async () => {
    const d = deferred<boolean>();
    vi.mocked(isFollowing).mockReturnValue(d.promise);
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    d.resolve(false);
    const button = await screen.findByRole("button", { name: FOLLOW });
    expect(button).toHaveTextContent("Follow");
    expect(button).not.toHaveAttribute("aria-pressed");
    expect(isFollowing).toHaveBeenCalledWith(287);
  });

  it('says "Following" with the unfollow action in its name when followed', async () => {
    vi.mocked(isFollowing).mockResolvedValue(true);
    mount();
    const button = await screen.findByRole("button", { name: UNFOLLOW });
    expect(button).toHaveTextContent("Following");
    expect(button).not.toHaveAttribute("aria-pressed");
  });

  it("follows optimistically with the snapshot, then refreshes the router", async () => {
    const d = deferred<{ following: boolean }>();
    vi.mocked(setFollow).mockReturnValue(d.promise);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: FOLLOW }));
    expect(await screen.findByRole("button", { name: UNFOLLOW })).toBeInTheDocument();
    expect(setFollow).toHaveBeenCalledWith({ ...props, follow: true });
    expect(refresh).not.toHaveBeenCalled();
    d.resolve({ following: true });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: UNFOLLOW })).toBeInTheDocument();
  });

  it("unfollows", async () => {
    vi.mocked(isFollowing).mockResolvedValue(true);
    vi.mocked(setFollow).mockResolvedValue({ following: false });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: UNFOLLOW }));
    expect(await screen.findByRole("button", { name: FOLLOW })).toBeInTheDocument();
    expect(setFollow).toHaveBeenCalledWith({ ...props, follow: false });
  });

  it("is aria-disabled, still focusable, and ignores presses while the write is pending", async () => {
    vi.mocked(setFollow).mockReturnValue(deferred<{ following: boolean }>().promise);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: FOLLOW }));
    const pending = await screen.findByRole("button", { name: UNFOLLOW });
    await waitFor(() => expect(pending).toHaveAttribute("aria-disabled", "true"));
    expect(pending).not.toBeDisabled();
    fireEvent.click(pending);
    expect(setFollow).toHaveBeenCalledTimes(1);
  });

  it("is not aria-disabled when idle", async () => {
    mount();
    expect(await screen.findByRole("button", { name: FOLLOW })).not.toHaveAttribute("aria-disabled");
  });

  it("rolls back and toasts when the action throws", async () => {
    vi.mocked(setFollow).mockRejectedValue(new Error("boom"));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: FOLLOW }));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: FOLLOW })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("rolls back silently and refetches the user on unauthenticated", async () => {
    vi.mocked(setFollow).mockResolvedValue({ error: "unauthenticated" });
    const spy = vi.spyOn(client, "invalidateQueries");
    mount();
    fireEvent.click(await screen.findByRole("button", { name: FOLLOW }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(screen.getByRole("button", { name: FOLLOW })).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
    expect(mockDanger).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("rolls back and says why on limit", async () => {
    vi.mocked(setFollow).mockResolvedValue({ error: "limit" });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: FOLLOW }));
    await waitFor(() =>
      expect(mockDanger).toHaveBeenCalledWith("You follow 200 people, the most allowed. Unfollow someone first."),
    );
    expect(screen.getByRole("button", { name: FOLLOW })).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  it("with initialFollowing makes no read, and refreshOnSave={false} keeps the page as it is", async () => {
    vi.mocked(setFollow).mockResolvedValue({ following: false });
    mount({ initialFollowing: true, refreshOnSave: false });
    fireEvent.click(screen.getByRole("button", { name: UNFOLLOW }));
    expect(await screen.findByRole("button", { name: FOLLOW })).toBeInTheDocument();
    await waitFor(() => expect(setFollow).toHaveBeenCalledTimes(1));
    expect(isFollowing).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keys the state per user: another user reads again", async () => {
    const { rerender } = mount();
    await screen.findByRole("button", { name: FOLLOW });
    mockUser({ user: { id: "u2" }, isLoading: false, error: null });
    rerender(
      <QueryClientProvider client={client}>
        <FollowButton {...props} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(isFollowing).toHaveBeenCalledTimes(2));
  });
});
