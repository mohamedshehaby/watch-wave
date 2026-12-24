import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AddToListControl from "@/features/lists/AddToListControl";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { createList, setListMembership } from "@/lib/actions/customLists";
import type { ListForTitle } from "@/lib/customLists";

const { mockDanger } = vi.hoisted(() => ({ mockDanger: vi.fn() }));

vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
const saveFailedToast = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => saveFailedToast }));
// The control reads its part of the page's one shared read (features/library/titleState.ts).
const getListsForTitle = vi.hoisted(() => vi.fn());
vi.mock("@/features/library/titleState", () => ({
  loadTitleState: async (_client: unknown, mediaType: string, tmdbId: number) => ({
    lists: await getListsForTitle(mediaType, tmdbId),
  }),
}));
vi.mock("@/lib/actions/customLists", () => ({
  setListMembership: vi.fn(),
  createList: vi.fn(),
}));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

// HeroUI's Popover needs matchMedia/ResizeObserver (absent in jsdom): stub it to always render
// its content. Checkbox, TextField and Button stay real. The real popover is covered by
// scripts/visual/signed-in/lists.mjs.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  type P = { children?: ReactNode; "aria-label"?: string };
  const PopoverRoot = ({ children, isOpen, onOpenChange }: P & { isOpen?: boolean; onOpenChange?: (o: boolean) => void }) => (
    <div data-testid="popover" data-open={String(!!isOpen)}>
      <button type="button" data-testid="stub-open" onClick={() => onOpenChange?.(true)} />
      {children}
    </div>
  );
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  const Dialog = ({ children, ...rest }: P) => (
    <div role="dialog" aria-label={rest["aria-label"]}>
      {children}
    </div>
  );
  return {
    ...actual,
    Popover: Object.assign(PopoverRoot, { Content: Passthrough, Dialog }),
    toast: { ...actual.toast, danger: mockDanger },
  };
});

const signedIn = { user: { id: "u1" }, isLoading: false, error: null };
const props = { mediaType: "movie" as const, tmdbId: 969681, title: "Test Movie", posterPath: null };
const lists: ListForTitle[] = [
  { id: "a", name: "Weekend picks", itemCount: 12, hasTitle: true },
  { id: "b", name: "Horror", itemCount: 4, hasTitle: false },
];

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

let client: QueryClient;
const mount = () =>
  render(
    <QueryClientProvider client={client}>
      <AddToListControl {...props} />
    </QueryClientProvider>,
  );
const mockUser = (v: unknown) => vi.mocked(useCurrentUser).mockReturnValue(v as never);
const box = (name: string) => screen.getByRole("checkbox", { name });

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockUser(signedIn);
  vi.mocked(getListsForTitle).mockResolvedValue(lists);
});

describe("AddToListControl", () => {
  it("renders nothing signed out and never reads lists", () => {
    mockUser({ user: null, isLoading: false, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(getListsForTitle).not.toHaveBeenCalled();
  });

  it("renders nothing while the user is loading", () => {
    mockUser({ user: undefined, isLoading: true, error: null });
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing until the lists load, then a trigger naming the membership", async () => {
    const d = deferred<ListForTitle[]>();
    vi.mocked(getListsForTitle).mockReturnValue(d.promise);
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    d.resolve(lists);
    expect(await screen.findByRole("button", { name: "In 1 list. Change lists" })).toBeInTheDocument();
    expect(getListsForTitle).toHaveBeenCalledWith("movie", 969681);
  });

  it('says "Add to list" when the title is in no list, and never sets aria-pressed', async () => {
    vi.mocked(getListsForTitle).mockResolvedValue([]);
    mount();
    const trigger = await screen.findByRole("button", { name: "Add to list" });
    expect(trigger).not.toHaveAttribute("aria-pressed");
    expect(screen.getByText("No lists yet.")).toBeInTheDocument();
  });

  it("shows one checkbox per list with its state", async () => {
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    expect(box("Weekend picks")).toBeChecked();
    expect(box("Horror")).not.toBeChecked();
  });

  it("checking a list adds optimistically with the full media", async () => {
    const d = deferred<{ member: boolean }>();
    vi.mocked(setListMembership).mockReturnValue(d.promise);
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    expect(await screen.findByRole("button", { name: "In 2 lists. Change lists" })).toBeInTheDocument();
    expect(box("Horror")).toBeChecked();
    expect(setListMembership).toHaveBeenCalledWith({ listId: "b", member: true, ...props });
    d.resolve({ member: true });
  });

  it("refreshes the router cache after a confirmed change only", async () => {
    vi.mocked(setListMembership).mockResolvedValueOnce({ error: "unauthenticated" }).mockResolvedValueOnce({ member: true });
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(setListMembership).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(box("Horror")).not.toBeChecked());
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it("unchecking removes", async () => {
    vi.mocked(setListMembership).mockResolvedValue({ member: false });
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Weekend picks"));
    expect(await screen.findByRole("button", { name: "Add to list" })).toBeInTheDocument();
    expect(setListMembership).toHaveBeenCalledWith(expect.objectContaining({ listId: "a", member: false }));
  });

  it("makes checkboxes read-only (still focusable) while a write is pending", async () => {
    vi.mocked(setListMembership).mockReturnValue(deferred<{ member: boolean }>().promise);
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await screen.findByRole("button", { name: "In 2 lists. Change lists" });
    await waitFor(() => expect(box("Weekend picks")).toHaveAttribute("aria-readonly", "true"));
    expect(box("Weekend picks")).not.toBeDisabled();
    fireEvent.click(box("Weekend picks"));
    expect(setListMembership).toHaveBeenCalledTimes(1);
    expect(box("Weekend picks")).toBeChecked();
  });

  it("checkboxes are not read-only when idle", async () => {
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    expect(box("Horror")).not.toHaveAttribute("aria-readonly");
  });

  it("rolls back and toasts when the action throws", async () => {
    vi.mocked(setListMembership).mockRejectedValue(new Error("boom"));
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));
    expect(box("Horror")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "In 1 list. Change lists" })).toBeInTheDocument();
  });

  it("rolls back silently and refetches the user on unauthenticated", async () => {
    vi.mocked(setListMembership).mockResolvedValue({ error: "unauthenticated" });
    const spy = vi.spyOn(client, "invalidateQueries");
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(box("Horror")).not.toBeChecked();
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  it("refetches the lists when one was deleted elsewhere (notFound)", async () => {
    vi.mocked(setListMembership).mockResolvedValue({ error: "notFound" });
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(getListsForTitle).toHaveBeenCalledTimes(2));
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  it("rolls back and says the list is full on limit", async () => {
    vi.mocked(setListMembership).mockResolvedValue({ error: "limit" });
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.click(box("Horror"));
    await waitFor(() => expect(mockDanger).toHaveBeenCalledWith("That list already has 500 titles."));
    expect(box("Horror")).not.toBeChecked();
  });

  it("creating a list from the popover adds the title and shows it checked", async () => {
    vi.mocked(createList).mockResolvedValue({ list: { id: "c", name: "October" } });
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    fireEvent.change(screen.getByLabelText("New list"), { target: { value: "October" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("checkbox", { name: "October" })).toBeChecked();
    expect(createList).toHaveBeenCalledWith({ name: "October", add: props });
    expect(screen.getByRole("button", { name: "In 2 lists. Change lists" })).toBeInTheDocument();
  });

  it("links to the lists page", async () => {
    mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    expect(screen.getByRole("link", { name: "Manage lists" })).toHaveAttribute("href", "/lists");
  });

  it("keys lists per user: another user refetches", async () => {
    const { rerender } = mount();
    await screen.findByRole("button", { name: "In 1 list. Change lists" });
    mockUser({ user: { id: "u2" }, isLoading: false, error: null });
    rerender(
      <QueryClientProvider client={client}>
        <AddToListControl {...props} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(getListsForTitle).toHaveBeenCalledTimes(2));
  });
});
