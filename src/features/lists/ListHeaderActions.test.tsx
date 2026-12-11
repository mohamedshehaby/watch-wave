import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockRename, mockDelete, mockRefresh, mockPush, mockToast } = vi.hoisted(() => ({
  mockRename: vi.fn(),
  mockDelete: vi.fn(),
  mockRefresh: vi.fn(),
  mockPush: vi.fn(),
  mockToast: vi.fn(),
}));
vi.mock("@/lib/actions/customLists", () => ({ renameList: mockRename, deleteList: mockDelete }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh, push: mockPush }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockToast }));

// AlertDialog's overlay needs matchMedia/ResizeObserver (absent in jsdom): render it inline when open.
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Backdrop = ({ children, isOpen }: { children?: ReactNode; isOpen?: boolean }) =>
    isOpen ? <div role="alertdialog">{children}</div> : null;
  return {
    ...actual,
    AlertDialog: Object.assign(Pass, {
      Backdrop,
      Container: Pass,
      Dialog: Pass,
      Header: Pass,
      Heading: Pass,
      Body: Pass,
      Footer: Pass,
    }),
  };
});

import ListHeaderActions from "./ListHeaderActions";

const ID = "cjld2cjxh0000qzrmn831i7rn";
function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ListHeaderActions listId={ID} name="Weekend picks" />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => vi.clearAllMocks());

describe("ListHeaderActions", () => {
  it("renames and refreshes the page", async () => {
    mockRename.mockResolvedValue({ name: "Horror" });
    const user = setup();
    const input = screen.getByLabelText("List name");
    expect(input).toHaveValue("Weekend picks");
    await user.clear(input);
    await user.type(input, "Horror");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await waitFor(() => expect(mockRename).toHaveBeenCalledWith({ listId: ID, name: "Horror" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it("explains a duplicate name", async () => {
    mockRename.mockResolvedValue({ error: "duplicate" });
    const user = setup();
    const input = screen.getByLabelText("List name");
    await user.clear(input);
    await user.type(input, "Horror");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    expect(await screen.findByText("You already have a list with that name.")).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("does not submit a blank or unchanged name", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await user.clear(screen.getByLabelText("List name"));
    await user.click(screen.getByRole("button", { name: "Rename" }));
    expect(mockRename).not.toHaveBeenCalled();
  });

  it("deletes only after confirming, then goes to /lists", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    const user = setup();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete list" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent('Delete "Weekend picks"?');
    expect(mockDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ listId: ID }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/lists"));
  });

  it("toasts when delete throws and stays on the page", async () => {
    mockDelete.mockRejectedValue(new Error("boom"));
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Delete list" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    expect(mockPush).not.toHaveBeenCalled();
  });
});
