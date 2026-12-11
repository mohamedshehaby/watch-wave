import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockCreateList, mockRefresh, mockToast } = vi.hoisted(() => ({
  mockCreateList: vi.fn(),
  mockRefresh: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock("@/lib/actions/customLists", () => ({ createList: mockCreateList }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockToast }));

import NewListForm from "./NewListForm";

const media = { mediaType: "movie" as const, tmdbId: 969681, title: "T", posterPath: null };

function setup(props: Partial<Parameters<typeof NewListForm>[0]> = {}) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const onCreated = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <NewListForm onCreated={onCreated} {...props} />
    </QueryClientProvider>,
  );
  return { invalidate, onCreated, user: userEvent.setup() };
}

beforeEach(() => vi.clearAllMocks());

describe("NewListForm", () => {
  it("creates the list, clears the field and reports it", async () => {
    mockCreateList.mockResolvedValue({ list: { id: "c1", name: "Horror" } });
    const { onCreated, user } = setup();
    await user.type(screen.getByLabelText("New list"), "Horror");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: "c1", name: "Horror" }));
    expect(mockCreateList).toHaveBeenCalledWith({ name: "Horror" });
    expect(screen.getByLabelText("New list")).toHaveValue("");
  });

  it("passes the title to add when given one", async () => {
    mockCreateList.mockResolvedValue({ list: { id: "c1", name: "A" } });
    const { user } = setup({ add: media });
    await user.type(screen.getByLabelText("New list"), "A");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mockCreateList).toHaveBeenCalledWith({ name: "A", add: media }));
  });

  it("does not submit a blank name", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("New list"), "   ");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(mockCreateList).not.toHaveBeenCalled();
  });

  it("caps input at 60 characters", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("New list"), "x".repeat(70));
    expect(screen.getByLabelText("New list")).toHaveValue("x".repeat(60));
  });

  it("explains a duplicate name and keeps the text", async () => {
    mockCreateList.mockResolvedValue({ error: "duplicate" });
    const { onCreated, user } = setup();
    await user.type(screen.getByLabelText("New list"), "Horror");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("You already have a list with that name.")).toBeInTheDocument();
    expect(screen.getByLabelText("New list")).toHaveValue("Horror");
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("explains the list limit", async () => {
    mockCreateList.mockResolvedValue({ error: "limit" });
    const { user } = setup();
    await user.type(screen.getByLabelText("New list"), "A");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("You can have up to 50 lists.")).toBeInTheDocument();
  });

  it("signed out meanwhile: refetches the user and refreshes, no toast", async () => {
    mockCreateList.mockResolvedValue({ error: "unauthenticated" });
    const { invalidate, user } = setup();
    await user.type(screen.getByLabelText("New list"), "A");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(mockRefresh).toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("toasts when the action throws", async () => {
    mockCreateList.mockRejectedValue(new Error("db down"));
    const { user } = setup();
    await user.type(screen.getByLabelText("New list"), "A");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
  });
});
