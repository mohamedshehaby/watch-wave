import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import TitleNote from "@/features/notes/TitleNote";
import { setNoteDraft } from "@/features/notes/noteDrafts";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { setNote } from "@/lib/actions/notes";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
const saveFailedToast = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => saveFailedToast }));
// The control reads its part of the page's one shared read (features/library/titleState.ts).
const getNote = vi.hoisted(() => vi.fn());
vi.mock("@/features/library/titleState", () => ({
  loadTitleState: async (_client: unknown, mediaType: string, tmdbId: number, userId: string) => ({
    note: await getNote(mediaType, tmdbId, userId),
  }),
}));
vi.mock("@/lib/actions/notes", () => ({ setNote: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
// The overlay needs browser APIs jsdom lacks; the fields and buttons stay real.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Backdrop = ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div role="alertdialog">{children}</div> : null;
  return {
    ...actual,
    AlertDialog: { Backdrop, Container: Pass, Dialog: Pass, Header: Pass, Heading: Pass, Body: Pass, Footer: Pass },
  };
});

const media = { mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: "/p.jpg" } as const;
const mockUser = (user: unknown) => vi.mocked(useCurrentUser).mockReturnValue({ user, isLoading: false, error: null } as never);
const button = (name: string) => screen.getByRole("button", { name });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your note" });
const type = (value: string) => fireEvent.change(box(), { target: { value } });

let client: QueryClient;
let tree: () => ReactNode;
const mount = () => {
  tree = () => (
    <QueryClientProvider client={client}>
      <TitleNote {...media} />
    </QueryClientProvider>
  );
  return render(tree());
};
const openEditor = async (name: string) => {
  const view = mount();
  fireEvent.click(await screen.findByRole("button", { name }));
  return view;
};

// React Query tells React about the result in a later task: wait for it, or the old note is still on screen.
const refetch = () =>
  act(async () => {
    await client.refetchQueries();
    await new Promise((r) => setTimeout(r, 20));
  });
const promptsOnUnload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const id of ["u1", "u2"]) setNoteDraft(`${id}:movie:603`, null);
  mockUser({ id: "u1" });
  vi.mocked(getNote).mockResolvedValue({ body: null });
  vi.mocked(setNote).mockImplementation(async ({ body }) => ({ body: body || null }));
});

describe("TitleNote", () => {
  it.each([null, undefined])("renders nothing and reads nothing without a user (%s)", (user) => {
    mockUser(user);
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(getNote).not.toHaveBeenCalled();
  });

  it("renders nothing until the note has loaded", async () => {
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    expect(await screen.findByRole("button", { name: "Add a note" })).not.toHaveFocus();
  });

  it("shows a note as text, never markup", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "<b>bold</b>\n**x**" });
    const { container } = mount();
    await screen.findByRole("button", { name: "Edit your note" });
    expect(container.querySelector("p")?.textContent).toBe("<b>bold</b>\n**x**");
    expect(container.querySelector("b")).toBeNull();
  });

  it("adds a note: one save on Save only, then shows it with focus on Edit", async () => {
    await openEditor("Add a note");
    await waitFor(() => expect(box()).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Delete note" })).toBeNull();
    type("Sam said so ");
    expect(screen.getByText(/11 \/ 2000/)).toBeInTheDocument();
    expect(setNote).not.toHaveBeenCalled();
    fireEvent.click(button("Save"));
    await waitFor(() => expect(button("Edit your note")).toHaveFocus());
    expect(setNote).toHaveBeenCalledExactlyOnceWith({ ...media, body: "Sam said so", expectedUserId: "u1" });
    expect(screen.getByText("Sam said so")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the text, read-only, while saving, and ignores Cancel", async () => {
    vi.mocked(setNote).mockReturnValue(new Promise(() => {}));
    await openEditor("Add a note");
    type("draft");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(box()).toHaveAttribute("readonly"));
    expect(button("Save")).toHaveAttribute("aria-disabled", "true");
    expect(button("Save")).not.toBeDisabled();
    fireEvent.click(button("Cancel"));
    expect(box()).toHaveValue("draft");
  });

  it("keeps the text when the save throws, and can save again", async () => {
    vi.mocked(setNote).mockRejectedValueOnce(new Error("down"));
    await openEditor("Add a note");
    type("draft");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));
    expect(box()).toHaveValue("draft");
    await waitFor(() => expect(box()).not.toHaveAttribute("readonly"));
    fireEvent.click(button("Save"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(screen.getByText("draft")).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledTimes(2);
  });

  it("keeps the text when signed out meanwhile, even once the user is gone from the cache", async () => {
    vi.mocked(setNote).mockResolvedValue({ error: "unauthenticated" });
    const view = await openEditor("Add a note");
    type("draft");
    fireEvent.click(button("Save"));
    expect(await screen.findByRole("alert")).toHaveTextContent("You are no longer signed in to this account, so this was not saved.");
    expect(screen.getByRole("link")).toHaveAttribute("target", "_blank");
    mockUser(null);
    view.rerender(tree());
    expect(box()).toHaveValue("draft");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says a note is too long instead of cutting or sending it", async () => {
    await openEditor("Add a note");
    expect(box()).not.toHaveAttribute("maxlength");
    type("a".repeat(2001));
    expect(screen.getByText("Notes can be up to 2000 characters.")).toBeInTheDocument();
    expect(box()).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(button("Save"));
    expect(setNote).not.toHaveBeenCalled();
    expect(box().value).toHaveLength(2001);
  });

  it("Cancel and an unchanged Save close without a write", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "old" });
    await openEditor("Edit your note");
    type("new");
    fireEvent.click(button("Cancel"));
    expect(screen.getByText("old")).toBeInTheDocument();
    fireEvent.click(button("Edit your note"));
    expect(box()).toHaveValue("old");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(button("Edit your note")).toHaveFocus());
    expect(setNote).not.toHaveBeenCalled();
  });

  it("deletes only after confirming", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "old" });
    await openEditor("Edit your note");
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Keep it"));
    expect(setNote).not.toHaveBeenCalled();
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Delete"));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledExactlyOnceWith({ ...media, body: "", expectedUserId: "u1" });
  });

  it("keeps showing the note when a refetch finds the session gone, and an emptied editor still asks the server", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "ORIGINAL" });
    mount();
    await screen.findByText("ORIGINAL");
    vi.mocked(getNote).mockResolvedValue({ error: "unauthenticated" });
    vi.mocked(setNote).mockResolvedValue({ error: "unauthenticated" });
    await refetch();
    expect(screen.getByText("ORIGINAL")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();

    fireEvent.click(button("Edit your note"));
    await refetch();
    type("");
    fireEvent.click(button("Save"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledTimes(1);
    expect(box()).toBeInTheDocument();
  });

  it("never shows one account's draft or note to another, and gives the draft back to its owner", async () => {
    const view = await openEditor("Add a note");
    type("private to u1");
    vi.mocked(getNote).mockResolvedValue({ body: "u2's note" });
    mockUser({ id: "u2" });
    view.rerender(tree());
    expect(await screen.findByText("u2's note")).toBeInTheDocument();
    expect(getNote).toHaveBeenLastCalledWith("movie", 603, "u2");
    expect(screen.queryByRole("textbox")).toBeNull();
    mockUser({ id: "u1" });
    view.rerender(tree());
    expect(box()).toHaveValue("private to u1");
  });

  it("restores the draft after leaving the page, without taking focus, until Cancel", async () => {
    const view = await openEditor("Add a note");
    type("half a thought");
    view.unmount();
    const back = mount();
    expect(box()).toHaveValue("half a thought");
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(box()).not.toHaveFocus();
    fireEvent.click(button("Cancel"));
    back.unmount();
    mount();
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
  });

  it("a save still running when the user leaves: locked on return, kept if it fails, dropped if it lands", async () => {
    let settle!: { resolve: (v: { body: string }) => void; reject: (e: Error) => void };
    vi.mocked(setNote).mockImplementation(() => new Promise((resolve, reject) => (settle = { resolve, reject })));
    const view = await openEditor("Add a note");
    type("draft");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => settle.reject(new Error("down")));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));

    const back = mount();
    expect(box()).toHaveValue("draft");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(2));
    back.unmount();
    mount();
    expect(box()).toHaveAttribute("readonly");
    await act(async () => settle.resolve({ body: "draft" }));
    expect(await screen.findByRole("button", { name: "Edit your note" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("asks before a full page load while there are unsaved changes, also after leaving the title", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "old" });
    const view = await openEditor("Edit your note");
    expect(promptsOnUnload()).toBe(false);
    type("new");
    expect(promptsOnUnload()).toBe(true);
    view.unmount();
    expect(promptsOnUnload()).toBe(true);
    mount();
    fireEvent.click(button("Save"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(promptsOnUnload()).toBe(false);
  });

  it("a Save with no edits never writes, even when the note changed elsewhere since the editor opened", async () => {
    vi.mocked(getNote).mockResolvedValue({ body: "old" });
    await openEditor("Edit your note");
    vi.mocked(getNote).mockResolvedValue({ body: "newer, from the phone" });
    await refetch();
    fireEvent.click(button("Save"));
    expect(await screen.findByText("newer, from the phone")).toBeInTheDocument();
    expect(setNote).not.toHaveBeenCalled();
  });
});
