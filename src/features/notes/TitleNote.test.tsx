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
// A note's version is its updatedAt: V1 when the editor opens, V2 once it is changed elsewhere, SAVED after a save here.
const V1 = "2026-12-20T10:00:00.000Z";
const V2 = "2026-12-21T08:30:00.250Z";
const SAVED = "2026-12-22T12:00:00.000Z";
const stored = (body: string | null, updatedAt: string | null = body === null ? null : V1) => ({ body, updatedAt });
const conflict = (body: string | null, updatedAt: string | null = body === null ? null : V2) =>
  ({ error: "conflict", body, updatedAt }) as const;
/** What setNote was sent: the text, and the version the editor expects the stored note to have. */
const sent = (body: string, expectedUpdatedAt: string | null) => ({ ...media, body, expectedUserId: "u1", expectedUpdatedAt });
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
  vi.mocked(getNote).mockResolvedValue(stored(null));
  vi.mocked(setNote).mockReset();
  vi.mocked(setNote).mockImplementation(async ({ body }) => stored(body || null, body ? SAVED : null));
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
    vi.mocked(getNote).mockResolvedValue(stored("<b>bold</b>\n**x**"));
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
    expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("Sam said so", null));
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
    vi.mocked(getNote).mockResolvedValue(stored("old"));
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
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    await openEditor("Edit your note");
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Keep it"));
    expect(setNote).not.toHaveBeenCalled();
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Delete"));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("", V1));
  });

  it("keeps showing the note when a refetch finds the session gone, and an emptied editor still asks the server", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("ORIGINAL"));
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
    vi.mocked(getNote).mockResolvedValue(stored("u2's note"));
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
    let settle!: { resolve: (v: { body: string; updatedAt: string }) => void; reject: (e: Error) => void };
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
    await act(async () => settle.resolve({ body: "draft", updatedAt: SAVED }));
    expect(await screen.findByRole("button", { name: "Edit your note" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("asks before a full page load while there are unsaved changes, also after leaving the title", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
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
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    await openEditor("Edit your note");
    vi.mocked(getNote).mockResolvedValue(stored("newer, from the phone", V2));
    await refetch();
    fireEvent.click(button("Save"));
    expect(await screen.findByText("newer, from the phone")).toBeInTheDocument();
    expect(setNote).not.toHaveBeenCalled();
  });
});

describe("TitleNote: a note changed elsewhere after the editor opened", () => {
  const status = () => screen.getByRole("status");
  /** Opens the editor on "old" (V1), types "mine" and saves, with the server answering `answer`. */
  const refusedSave = async (answer: ReturnType<typeof conflict>) => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(answer);
    const view = await openEditor("Edit your note");
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    return view;
  };

  it("sends the version the editor opened with, never one read since", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    await openEditor("Edit your note");
    vi.mocked(getNote).mockResolvedValue(stored("newer, from the phone", V2));
    await refetch();
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("mine", V1)));
  });

  it("the next save carries the version the last one answered, so it does not conflict with itself", async () => {
    await openEditor("Add a note");
    type("one");
    fireEvent.click(button("Save"));
    fireEvent.click(await screen.findByRole("button", { name: "Edit your note" }));
    type("two");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(2));
    expect(setNote).toHaveBeenLastCalledWith(sent("two", SAVED));
  });

  it("a refused save keeps the text, says so politely and shows the other version, read-only", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    await openEditor("Edit your note");
    // The live region is there before it has anything to say.
    expect(status()).toBeEmptyDOMElement();
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() =>
      expect(status()).toHaveTextContent(
        "This note was changed somewhere else after you opened it, so your change was not saved. Your text is still in the editor.",
      ),
    );
    expect(box()).toHaveValue("mine");
    expect(box()).not.toHaveAttribute("readonly");
    expect(screen.getByText("The other version")).toBeInTheDocument();
    const other = screen.getByText("newer, from the phone");
    expect(other).toHaveAttribute("dir", "auto");
    expect(other.closest("textarea, input, [contenteditable]")).toBeNull();
    // The message is the announcement: no "Could not save. Try again." toast, an alert, on top of it.
    expect(saveFailedToast).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(promptsOnUnload()).toBe(true);
    // The choice takes the place of Save and Cancel, in the same Tab order after the text.
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    const order = screen.getAllByRole("button").map((b) => b.textContent);
    expect(order.slice(0, 2)).toEqual(["Save mine anyway", "Discard mine"]);
    expect(box().compareDocumentPosition(button("Save mine anyway")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Save turns into "Save mine anyway" in place, and a held Enter repeats a submit: without this, one long
  // key press would save over the other version before it was ever seen.
  it("a refusal takes the focus off the button that was pressed, and off Save mine anyway after a second one", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    await openEditor("Edit your note");
    type("mine");
    button("Save").focus();
    fireEvent.click(button("Save"));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    const message = () => screen.getByText(/somewhere else after you opened it/);
    expect(message()).toHaveFocus();
    expect(message()).toHaveAttribute("tabindex", "-1");
    // The choice is the next Tab stop, not the current one.
    expect(button("Save mine anyway")).not.toHaveFocus();

    vi.mocked(setNote).mockResolvedValueOnce(conflict("newest, from the tablet", SAVED));
    button("Save mine anyway").focus();
    fireEvent.click(button("Save mine anyway"));
    await screen.findByText("newest, from the tablet");
    expect(message()).toHaveFocus();
  });

  it("a refusal leaves the focus alone when it is in the text or outside the editor", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    await openEditor("Edit your note");
    type("mine");
    box().focus();
    fireEvent.click(button("Save"));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    expect(box()).toHaveFocus();
  });

  it("Save mine anyway sends the version just received, and wins", async () => {
    await refusedSave(conflict("newer, from the phone"));
    fireEvent.click(button("Save mine anyway"));
    await waitFor(() => expect(button("Edit your note")).toHaveFocus());
    expect(setNote).toHaveBeenCalledTimes(2);
    expect(setNote).toHaveBeenNthCalledWith(1, sent("mine", V1));
    expect(setNote).toHaveBeenNthCalledWith(2, sent("mine", V2));
    expect(screen.getByText("mine")).toBeInTheDocument();
    expect(screen.queryByText("newer, from the phone")).toBeNull();
    expect(promptsOnUnload()).toBe(false);
  });

  it("the text can still be edited before Save mine anyway, and a second refusal shows the newest version", async () => {
    await refusedSave(conflict("newer, from the phone"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newest, from the tablet", SAVED));
    type("mine, merged");
    fireEvent.click(button("Save mine anyway"));
    expect(await screen.findByText("newest, from the tablet")).toBeInTheDocument();
    expect(screen.queryByText("newer, from the phone")).toBeNull();
    expect(box()).toHaveValue("mine, merged");
    fireEvent.click(button("Save mine anyway"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(setNote).toHaveBeenLastCalledWith(sent("mine, merged", SAVED));
  });

  it("Discard mine drops the draft and shows the stored note, with no other write", async () => {
    await refusedSave(conflict("newer, from the phone"));
    fireEvent.click(button("Discard mine"));
    await waitFor(() => expect(button("Edit your note")).toHaveFocus());
    expect(screen.getByText("newer, from the phone")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(setNote).toHaveBeenCalledTimes(1);
    expect(promptsOnUnload()).toBe(false);
    // Editing again starts from the stored note and its version.
    fireEvent.click(button("Edit your note"));
    expect(box()).toHaveValue("newer, from the phone");
    expect(screen.queryByText("The other version")).toBeNull();
    type("on top of theirs");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenLastCalledWith(sent("on top of theirs", V2)));
  });

  it("collapses a long other version", async () => {
    await refusedSave(conflict("x".repeat(700)));
    expect(screen.getByText(`${"x".repeat(600)}…`)).toBeInTheDocument();
    fireEvent.click(button("Read more"));
    expect(screen.getByText("x".repeat(700))).toBeInTheDocument();
    // Reading it submits nothing.
    expect(setNote).toHaveBeenCalledTimes(1);
  });

  it("a note deleted elsewhere: says so, shows no other version, and Save mine anyway writes a new note", async () => {
    await refusedSave(conflict(null));
    expect(status()).toHaveTextContent("This note was deleted somewhere else after you opened it");
    expect(screen.queryByText("The other version")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete note" })).toBeNull();
    expect(box()).toHaveValue("mine");
    fireEvent.click(button("Save mine anyway"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(setNote).toHaveBeenLastCalledWith(sent("mine", null));
  });

  it("a first note is not written over one added elsewhere meanwhile", async () => {
    vi.mocked(setNote).mockResolvedValueOnce(conflict("theirs"));
    await openEditor("Add a note");
    type("mine");
    fireEvent.click(button("Save"));
    expect(await screen.findByText("theirs")).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("mine", null));
    expect(box()).toHaveValue("mine");
    fireEvent.click(button("Discard mine"));
    expect(await screen.findByRole("button", { name: "Edit your note" })).toBeInTheDocument();
    expect(screen.getByText("theirs")).toBeInTheDocument();
  });

  it("the same text already stored is a save, not a conflict (a retry after a lost answer)", async () => {
    vi.mocked(setNote).mockRejectedValueOnce(new Error("answer lost"));
    await openEditor("Add a note");
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));
    // The first try did land.
    vi.mocked(setNote).mockResolvedValueOnce(conflict("mine"));
    await waitFor(() => expect(box()).not.toHaveAttribute("readonly"));
    fireEvent.click(button("Save"));
    await waitFor(() => expect(button("Edit your note")).toHaveFocus());
    expect(screen.getByText("mine")).toBeInTheDocument();
    expect(saveFailedToast).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    // And the note's real version is the one kept.
    fireEvent.click(button("Edit your note"));
    type("more");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenLastCalledWith(sent("more", V2)));
  });

  it("deleting a note already deleted elsewhere just closes", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict(null));
    await openEditor("Edit your note");
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Delete"));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
  });

  const deleteNote = () => {
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Delete"));
  };
  /** Opens the editor on "old" (V1) and deletes with nothing typed; the server answers that the note is now "newer". */
  const refusedDelete = async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    await openEditor("Edit your note");
    deleteNote();
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
  };

  it("a delete does not remove a note changed elsewhere: it says so, and the editor moves on to that note", async () => {
    await refusedDelete();
    expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("", V1));
    expect(status()).toHaveTextContent(
      "This note was changed somewhere else after you opened it, so it was not deleted. The editor now shows its current version.",
    );
    // The old note was never the user's text: left in the editor, Save would write it over the newer one.
    expect(box()).toHaveValue("newer, from the phone");
    // So there is nothing of theirs to choose between: no second copy of the note, Save and Cancel as in any editor.
    expect(screen.queryByText("The other version")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save mine anyway" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard mine" })).toBeNull();
    expect(button("Cancel")).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
    expect(promptsOnUnload()).toBe(false);
    fireEvent.click(button("Save"));
    expect(await screen.findByRole("button", { name: "Edit your note" })).toBeInTheDocument();
    expect(screen.getByText("newer, from the phone")).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledTimes(1);
  });

  it("after a refused delete, Delete note removes the version the editor now shows, however often it changes", async () => {
    await refusedDelete();
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newest, from the tablet", SAVED));
    deleteNote();
    await waitFor(() => expect(box()).toHaveValue("newest, from the tablet"));
    expect(setNote).toHaveBeenLastCalledWith(sent("", V2));
    expect(status()).toHaveTextContent("so it was not deleted");
    deleteNote();
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(setNote).toHaveBeenLastCalledWith(sent("", SAVED));
    expect(setNote).toHaveBeenCalledTimes(3);
  });

  it("after a refused delete, typing over the note now shown is an ordinary save on top of it", async () => {
    await refusedDelete();
    type("newer, from the phone, and more");
    expect(promptsOnUnload()).toBe(true);
    fireEvent.click(button("Save"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(setNote).toHaveBeenLastCalledWith(sent("newer, from the phone, and more", V2));
  });

  it("a refused delete pressed over typed text keeps that text, like any refused save", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    await openEditor("Edit your note");
    type("mine");
    deleteNote();
    await waitFor(() => expect(status()).toHaveTextContent("Your text is still in the editor."));
    expect(setNote).toHaveBeenCalledExactlyOnceWith(sent("", V1));
    expect(box()).toHaveValue("mine");
    expect(screen.getByText("newer, from the phone")).toBeInTheDocument();
    expect(button("Delete note")).toBeInTheDocument();
    fireEvent.click(button("Save mine anyway"));
    await screen.findByRole("button", { name: "Edit your note" });
    expect(setNote).toHaveBeenLastCalledWith(sent("mine", V2));
  });

  it("an emptied editor's Save, refused, stays empty, and Save mine anyway sends the delete again", async () => {
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockResolvedValueOnce(conflict("newer, from the phone"));
    await openEditor("Edit your note");
    type("");
    fireEvent.click(button("Save"));
    expect(await screen.findByText("newer, from the phone")).toBeInTheDocument();
    expect(box()).toHaveValue("");
    fireEvent.click(button("Save mine anyway"));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(setNote).toHaveBeenNthCalledWith(1, sent("", V1));
    expect(setNote).toHaveBeenNthCalledWith(2, sent("", V2));
  });

  it("a refusal that arrives after the user left the page is there on return, text and all", async () => {
    let answer!: (v: ReturnType<typeof conflict>) => void;
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const view = await openEditor("Edit your note");
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => answer(conflict("newer, from the phone")));
    await waitFor(() => expect(saveFailedToast).toHaveBeenCalledTimes(1));

    mount();
    expect(box()).toHaveValue("mine");
    expect(status()).toHaveTextContent("This note was changed somewhere else");
    expect(screen.getByText("newer, from the phone")).toBeInTheDocument();
    // Like any draft restored on arrival, it takes no focus.
    expect(document.body).toHaveFocus();
    fireEvent.click(button("Save mine anyway"));
    await waitFor(() => expect(setNote).toHaveBeenLastCalledWith(sent("mine", V2)));
  });

  // The callbacks of a save belong to the section that sent it, which is gone by then: what counts is
  // whether the title's section is on screen when the answer arrives, not which instance asked.
  it("a refusal that arrives after the user left and came back is said by the editor on screen, with no toast", async () => {
    let answer!: (v: ReturnType<typeof conflict>) => void;
    vi.mocked(getNote).mockResolvedValue(stored("old"));
    vi.mocked(setNote).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const view = await openEditor("Edit your note");
    type("mine");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(setNote).toHaveBeenCalledTimes(1));
    view.unmount();
    mount();
    expect(box()).toHaveAttribute("readonly");
    await act(async () => answer(conflict("newer, from the phone")));
    await waitFor(() => expect(status()).toHaveTextContent("This note was changed somewhere else"));
    expect(box()).toHaveValue("mine");
    expect(screen.getByText("newer, from the phone")).toBeInTheDocument();
    expect(saveFailedToast).not.toHaveBeenCalled();
  });
});
