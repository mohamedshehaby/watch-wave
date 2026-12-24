import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockDelete, mockSignOut, mockRefresh } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockSignOut: vi.fn(),
  mockRefresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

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

// Without a password (Google only) unless a test says otherwise: the typed email alone confirms.
function setup(hasPassword = false) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountDangerZone email="Ada@Example.com" hasPassword={hasPassword} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Delete account" }));
  return screen.getByRole("alertdialog");
}

const assign = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("location", { assign });
});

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

  async function confirmWith(user: ReturnType<typeof userEvent.setup>) {
    const dialog = await openDialog(user);
    await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
    await user.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Delete account")!);
  }

  it("shows a generic alert and does not sign out when the action throws", async () => {
    mockDelete.mockRejectedValue(new Error("db down"));
    const user = setup();
    await confirmWith(user);
    expect((await screen.findByRole("alert")).textContent).toBe("Could not delete account, try again.");
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("closes the dialog and refreshes on unauthenticated, without the mismatch message", async () => {
    mockDelete.mockResolvedValue({ error: "unauthenticated" });
    const user = setup();
    await confirmWith(user);
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("That email does not match this account.")).toBeNull();
  });

  it("falls back to a full navigation home, with no failure alert, when sign-out rejects after the delete succeeded", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    mockSignOut.mockRejectedValue(new Error("network"));
    const user = setup();
    await confirmWith(user);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not navigate itself when sign-out succeeds", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    mockSignOut.mockResolvedValue(undefined);
    const user = setup();
    await confirmWith(user);
    await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
    expect(assign).not.toHaveBeenCalled();
  });

  it("ties the mismatch message to the email input and sets its type and autocomplete", async () => {
    mockDelete.mockResolvedValue({ error: "mismatch" });
    const user = setup();
    await confirmWith(user);
    const message = await screen.findByText("That email does not match this account.");
    const input = screen.getByLabelText("Type your email to confirm");
    expect(input.getAttribute("type")).toBe("email");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const ids = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toContain(message.closest("[id]")!.id);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("clears the input and messages when the dialog is cancelled and reopened", async () => {
    mockDelete.mockResolvedValue({ error: "mismatch" });
    const user = setup();
    await confirmWith(user);
    await screen.findByText("That email does not match this account.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await openDialog(user);
    expect((screen.getByLabelText("Type your email to confirm") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("That email does not match this account.")).toBeNull();
  });

  describe("an account with a password", () => {
    const confirmButton = (dialog: HTMLElement) =>
      Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Delete account")!;

    it("asks for no password when the account has none", async () => {
      const user = setup(false);
      await openDialog(user);
      expect(screen.queryByLabelText("Current password")).toBeNull();
    });

    it("stays locked until both the email and the current password are typed, then sends both", async () => {
      mockDelete.mockResolvedValue({ ok: true });
      const user = setup(true);
      const dialog = await openDialog(user);
      await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
      expect(confirmButton(dialog).disabled).toBe(true);
      const password = screen.getByLabelText("Current password");
      expect(password.getAttribute("type")).toBe("password");
      expect(password.getAttribute("autocomplete")).toBe("current-password");
      await user.type(password, "a-test-value");
      expect(confirmButton(dialog).disabled).toBe(false);
      await user.click(confirmButton(dialog));
      await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ confirmEmail: "ada@example.com", password: "a-test-value" }));
      await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
    });

    it("refreshes when the server wants a password this tab did not know about (set in another tab)", async () => {
      mockDelete.mockResolvedValue({ error: "wrongPassword" });
      const user = setup(false);
      await confirmWith(user);
      await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
      expect(mockSignOut).not.toHaveBeenCalled();
    });

    it.each([
      ["wrongPassword", "That is not your current password."],
      ["tooManyAttempts", "Too many attempts. Try again later."],
    ])("shows the %s message and does not sign out", async (error, text) => {
      mockDelete.mockResolvedValue({ error });
      const user = setup(true);
      const dialog = await openDialog(user);
      await user.type(screen.getByLabelText("Type your email to confirm"), "ada@example.com");
      await user.type(screen.getByLabelText("Current password"), "a-test-value");
      await user.click(confirmButton(dialog));
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.queryByText("That email does not match this account.")).toBeNull();
      expect(mockSignOut).not.toHaveBeenCalled();
    });
  });
});
