import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RatingControl from "@/features/ratings/RatingControl";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { setRating } from "@/lib/actions/ratings";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
const saveFailedToast = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => saveFailedToast }));
// The control reads its part of the page's one shared read (features/library/titleState.ts).
const getRating = vi.hoisted(() => vi.fn());
vi.mock("@/features/library/titleState", () => ({
  loadTitleState: async (_client: unknown, mediaType: string, tmdbId: number) => ({
    rating: await getRating(mediaType, tmdbId),
  }),
}));
vi.mock("@/lib/actions/ratings", () => ({ setRating: vi.fn() }));

// HeroUI v3's Popover renders through React Aria's overlay portal, which needs
// window.matchMedia and ResizeObserver, which jsdom lacks. This stand-in
// always renders the popover content; opening/closing (and Escape) is covered
// in a real browser by the Playwright script.
vi.mock("@heroui/react", () => {
  type P = { children?: ReactNode; "aria-label"?: string };
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  const PopoverRoot = ({
    children,
    isOpen,
    onOpenChange,
  }: P & { isOpen?: boolean; onOpenChange?: (o: boolean) => void }) => (
    <div data-testid="popover" data-open={String(!!isOpen)}>
      <button type="button" data-testid="stub-open" onClick={() => onOpenChange?.(true)} />
      {children}
    </div>
  );
  const Dialog = ({ children, ...rest }: P) => (
    <div role="dialog" aria-label={rest["aria-label"]}>
      {children}
    </div>
  );
  const Popover = Object.assign(PopoverRoot, { Content: Passthrough, Dialog });
  const Button = ({
    children,
    onPress,
    ...rest
  }: P & { onPress?: () => void; className?: string }) => (
    <button type="button" aria-label={rest["aria-label"]} className={rest.className} onClick={onPress}>
      {children}
    </button>
  );
  return { Popover, Button };
});

const signedIn = { user: { id: "u1" }, isLoading: false, error: null };
const props = { mediaType: "movie" as const, tmdbId: 969681, title: "Test Movie", posterPath: null };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let client: QueryClient;
function ui(p: typeof props | (Omit<typeof props, "mediaType"> & { mediaType: "tv" }) = props) {
  return (
    <QueryClientProvider client={client}>
      <RatingControl {...p} />
    </QueryClientProvider>
  );
}
const mount = () => render(ui());
const mockUser = (v: unknown) => vi.mocked(useCurrentUser).mockReturnValue(v as never);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockUser(signedIn);
});

describe("RatingControl", () => {
  it("renders nothing when signed out and never calls getRating", () => {
    mockUser({ user: null, isLoading: false, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(getRating).not.toHaveBeenCalled();
  });

  it("renders nothing while the user is still loading", () => {
    mockUser({ user: undefined, isLoading: true, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(getRating).not.toHaveBeenCalled();
  });

  it("renders nothing until getRating resolves, then the outline trigger", async () => {
    const d = deferred<number | null>();
    vi.mocked(getRating).mockReturnValue(d.promise);
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    d.resolve(null);
    expect(await screen.findByRole("button", { name: "Rate this title" })).toBeInTheDocument();
  });

  it("shows a saved rating", async () => {
    vi.mocked(getRating).mockResolvedValue(8);
    mount();
    const trigger = await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    expect(trigger).toHaveTextContent("8");
  });

  it("updates optimistically and sends the full LibraryMedia", async () => {
    vi.mocked(getRating).mockResolvedValue(null);
    const d = deferred<{ value: number | null }>();
    vi.mocked(setRating).mockReturnValue(d.promise);
    mount();
    await screen.findByRole("button", { name: "Rate this title" });
    fireEvent.click(screen.getByRole("button", { name: "Rate 9 out of 10" }));
    expect(await screen.findByRole("button", { name: "Your rating: 9 out of 10. Change rating" })).toBeInTheDocument();
    expect(setRating).toHaveBeenCalledWith({
      mediaType: "movie",
      tmdbId: 969681,
      title: "Test Movie",
      posterPath: null,
      value: 9,
    });
  });

  it("refreshes the router cache after a confirmed save, not after an error result", async () => {
    vi.mocked(getRating).mockResolvedValue(null);
    vi.mocked(setRating).mockResolvedValueOnce({ error: "unauthenticated" }).mockResolvedValueOnce({ value: 9 });
    mount();
    await screen.findByRole("button", { name: "Rate this title" });
    fireEvent.click(screen.getByRole("button", { name: "Rate 9 out of 10" }));
    await waitFor(() => expect(setRating).toHaveBeenCalledTimes(1));
    await screen.findByRole("button", { name: "Rate this title" });
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Rate 9 out of 10" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it("clears with value: null and returns to the outline trigger", async () => {
    vi.mocked(getRating).mockResolvedValue(8);
    vi.mocked(setRating).mockResolvedValue({ value: null });
    mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    fireEvent.click(screen.getByRole("button", { name: "Clear rating" }));
    expect(await screen.findByRole("button", { name: "Rate this title" })).toBeInTheDocument();
    expect(setRating).toHaveBeenCalledWith(expect.objectContaining({ value: null }));
  });

  it("disables the stars while a write is pending", async () => {
    vi.mocked(getRating).mockResolvedValue(null);
    vi.mocked(setRating).mockReturnValue(deferred<{ value: number | null }>().promise);
    mount();
    await screen.findByRole("button", { name: "Rate this title" });
    fireEvent.click(screen.getByRole("button", { name: "Rate 5 out of 10" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Rate 3 out of 10" })).toBeDisabled());
    expect(setRating).toHaveBeenCalledTimes(1);
  });

  it("rolls back on a rejected mutation", async () => {
    vi.mocked(getRating).mockResolvedValue(8);
    vi.mocked(setRating).mockRejectedValue(new Error("boom"));
    mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 10" }));
    await waitFor(() => expect(setRating).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" })).toBeInTheDocument();
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));
  });

  it("rolls back and invalidates the user when the server answers unauthenticated", async () => {
    vi.mocked(getRating).mockResolvedValue(8);
    vi.mocked(setRating).mockResolvedValue({ error: "unauthenticated" });
    const spy = vi.spyOn(client, "invalidateQueries");
    mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 10" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" })).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  it("renders nothing when getRating rejects", async () => {
    vi.mocked(getRating).mockRejectedValue(new Error("db down"));
    const { container } = mount();
    await waitFor(() => expect(getRating).toHaveBeenCalled());
    await waitFor(() => expect(client.getQueryCache().getAll()[0].state.status).toBe("error"));
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the control when a background refetch fails after data loaded", async () => {
    vi.mocked(getRating).mockResolvedValueOnce(8).mockRejectedValueOnce(new Error("offline"));
    mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    await client.refetchQueries({ queryKey: ["rating"] });
    await waitFor(() => expect(client.getQueryCache().getAll()[0].state.status).toBe("error"));
    expect(screen.getByRole("button", { name: "Your rating: 8 out of 10. Change rating" })).toBeInTheDocument();
  });

  it("pressing the already-selected star closes the popover without writing", async () => {
    vi.mocked(getRating).mockResolvedValue(8);
    mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    fireEvent.click(screen.getByTestId("stub-open"));
    expect(screen.getByTestId("popover")).toHaveAttribute("data-open", "true");
    fireEvent.click(screen.getByRole("button", { name: "Rate 8 out of 10" }));
    expect(screen.getByTestId("popover")).toHaveAttribute("data-open", "false");
    expect(setRating).not.toHaveBeenCalled();
  });

  it("reads the new title's rating after a prop change", async () => {
    vi.mocked(getRating).mockResolvedValueOnce(8).mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    rerender(ui({ ...props, mediaType: "tv", tmdbId: 51025 }));
    await waitFor(() => expect(getRating).toHaveBeenLastCalledWith("tv", 51025));
    expect(screen.queryByText("8")).not.toBeInTheDocument();
  });

  it("closes the popover when a star is picked", async () => {
    vi.mocked(getRating).mockResolvedValue(null);
    vi.mocked(setRating).mockReturnValue(deferred<{ value: number | null }>().promise);
    mount();
    await screen.findByRole("button", { name: "Rate this title" });
    const popover = screen.getByTestId("popover");
    fireEvent.click(screen.getByTestId("stub-open"));
    expect(popover).toHaveAttribute("data-open", "true");
    fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 10" }));
    await waitFor(() => expect(popover).toHaveAttribute("data-open", "false"));
  });

  it("keeps ratings per user: a different user refetches and never sees the old value", async () => {
    vi.mocked(getRating).mockResolvedValueOnce(8).mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = mount();
    await screen.findByRole("button", { name: "Your rating: 8 out of 10. Change rating" });
    mockUser({ user: { id: "u2" }, isLoading: false, error: null });
    rerender(ui());
    await waitFor(() => expect(getRating).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("8")).not.toBeInTheDocument();
  });
});
