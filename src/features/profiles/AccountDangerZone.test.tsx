import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockDelete, mockSignOut } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockSignOut: vi.fn(),
}));

vi.mock("@/lib/actions/account", () => ({ deleteAccount: mockDelete }));
vi.mock("next-auth/react", () => ({ signOut: mockSignOut }));

// React Aria's overlay needs matchMedia/ResizeObserver, which jsdom lacks; the
// real dialog is covered by the behavior harness. See Lightbox.test.tsx.
vi.mock("@heroui/react", async (orig) => {
  type P = { children?: ReactNode; isOpen?: boolean };
  const Passthrough = ({ children }: P) => <div>{children}</div>;
  return {
    ...(await orig<typeof import("@heroui/react")>()),
    AlertDialog: {
      Backdrop: ({ isOpen, children }: P) => (isOpen ? <div>{children}</div> : null),
      Container: Passthrough,
      Dialog: ({ children }: P) => <div role="alertdialog">{children}</div>,
      Header: Passthrough,
      Heading: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
    },
  };
});

import AccountDangerZone from "./AccountDangerZone";
import { paths } from "@/app/paths";

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountDangerZone email="Ada@Example.com" />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Delete account" }));
  return screen.getByRole("alertdialog");
}

beforeEach(() => vi.clearAllMocks());

describe("AccountDangerZone", () => {
  it("signs out to home", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: paths.home() });
  });

  it("keeps the confirm button disabled until the email matches, case-insensitively and trimmed", async () => {
    const user = setup();
    const dialog = await openDialog(user);
    const confirm = () =>
      Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Delete account")!;
    expect(screen.getByText("Delete account?")).toBeTruthy();
    expect(confirm().disabled).toBe(true);
    await user.type(screen.getByLabelText("Type your email to confirm"), "  ada@example.COM ");
    expect(confirm().disabled).toBe(false);
  });

  it("deletes then signs out to home on { ok: true }", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    const user = setup();
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
    await user.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Delete account")!);
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ confirmEmail: "ada@example.com" }));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: paths.home() }));
  });

  it("shows the mismatch message and does not sign out", async () => {
    mockDelete.mockResolvedValue({ error: "mismatch" });
    const user = setup();
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
    await user.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Delete account")!);
    expect(await screen.findByText("That email does not match this account.")).toBeTruthy();
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
