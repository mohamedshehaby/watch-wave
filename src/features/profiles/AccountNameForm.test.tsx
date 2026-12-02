import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockUpdateName, mockRefresh } = vi.hoisted(() => ({
  mockUpdateName: vi.fn(),
  mockRefresh: vi.fn(),
}));

vi.mock("@/lib/actions/account", () => ({ updateName: mockUpdateName }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

import AccountNameForm from "./AccountNameForm";

function setup() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <AccountNameForm initialName="Ada" />
    </QueryClientProvider>,
  );
  return { invalidate, user: userEvent.setup() };
}

beforeEach(() => vi.clearAllMocks());

describe("AccountNameForm", () => {
  it("saves, invalidates the cached user and refreshes the page", async () => {
    mockUpdateName.mockResolvedValue({ name: "Ada L" });
    const { invalidate, user } = setup();
    const input = screen.getByLabelText("Name");
    await user.clear(input);
    await user.type(input, "Ada L");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mockUpdateName).toHaveBeenCalledWith({ name: "Ada L" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("shows the validation message on { error: 'invalid' }", async () => {
    mockUpdateName.mockResolvedValue({ error: "invalid" });
    const { invalidate, user } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Name must be 1–50 characters.")).toBeTruthy();
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("shows a generic alert when the action throws", async () => {
    mockUpdateName.mockRejectedValue(new Error("db down"));
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save name, try again.");
  });

  it("shows the trimmed name after a save", async () => {
    mockUpdateName.mockResolvedValue({ name: "Ada L" });
    const { user } = setup();
    const input = screen.getByLabelText("Name") as HTMLInputElement;
    await user.clear(input);
    await user.type(input, "  Ada L  ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(input.value).toBe("Ada L"));
  });
});
