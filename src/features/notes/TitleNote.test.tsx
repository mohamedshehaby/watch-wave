import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import TitleNote from "@/features/notes/TitleNote";
import { saveFailedToast } from "@/features/common/saveFailedToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getNote, setNote } from "@/lib/actions/notes";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));
vi.mock("@/features/common/saveFailedToast", () => ({ saveFailedToast: vi.fn() }));
vi.mock("@/lib/actions/notes", () => ({ getNote: vi.fn(), setNote: vi.fn() }));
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

let tree: () => ReactNode;
const mount = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

beforeEach(() => {
  mockUser({ id: "u1" });
  vi.mocked(getNote).mockResolvedValue(null);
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
    vi.mocked(getNote).mockResolvedValue("<b>bold</b>\n**x**");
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
    expect(setNote).toHaveBeenCalledExactlyOnceWith({ ...media, body: "Sam said so" });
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
    expect(await screen.findByRole("alert")).toHaveTextContent("You are signed out, so this was not saved.");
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
    vi.mocked(getNote).mockResolvedValue("old");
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
    vi.mocked(getNote).mockResolvedValue("old");
    await openEditor("Edit your note");
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Keep it"));
    expect(setNote).not.toHaveBeenCalled();
    fireEvent.click(button("Delete note"));
    fireEvent.click(button("Delete"));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(setNote).toHaveBeenCalledExactlyOnceWith({ ...media, body: "" });
  });
});
