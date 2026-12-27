import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({
  change: vi.fn(),
  set: vi.fn(),
  everywhere: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  refresh: vi.fn(),
  confirmDrop: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("@/lib/actions/account", () => ({ changePassword: m.change, setPassword: m.set, signOutEverywhere: m.everywhere }));
vi.mock("next-auth/react", () => ({ signIn: m.signIn, signOut: m.signOut }));
vi.mock("@/features/notes/noteDrafts", () => ({ confirmDropNoteDrafts: m.confirmDrop }));

// React Aria's overlay needs matchMedia/ResizeObserver, which jsdom lacks. See AccountDangerZone.test.tsx.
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

import SecuritySection from "./SecuritySection";
import { paths } from "@/app/paths";
import { hasSignedOutHint, signedInSince, signedOutHint } from "@/lib/authHint";

const assign = vi.fn();
const FAILED =
  "Something went wrong. Your password may or may not have changed: if the new one does not work, sign in with the old one.";

function setup(hasPassword = true) {
  render(<SecuritySection email="ada@example.com" hasPassword={hasPassword} />);
  return userEvent.setup();
}

async function submitChange(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Current password/), "old-password");
  await user.type(screen.getByLabelText(/^New password/), "new-password");
  await user.click(screen.getByRole("button", { name: "Change password" }));
}

async function confirmEverywhere(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Sign out everywhere" }));
  const dialog = screen.getByRole("alertdialog");
  await user.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Sign out everywhere")!);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("location", { assign });
  m.confirmDrop.mockReturnValue(true);
});

describe("SecuritySection: change password", () => {
  it("is the #security section, with left-to-right password fields that never lock the form natively", () => {
    setup();
    expect(screen.getByRole("heading", { level: 2, name: "Security" })).toHaveAttribute("id", "security");
    expect(screen.getByRole("form", { name: "Change password" })).toBeInTheDocument();
    const current = screen.getByLabelText(/^Current password/);
    const next = screen.getByLabelText(/^New password/);
    for (const input of [current, next]) {
      expect(input).toHaveAttribute("type", "password");
      expect(input).toHaveAttribute("dir", "ltr");
      // validationBehavior="aria": required is announced, not enforced by the browser.
      expect(input).not.toHaveAttribute("required");
      expect(input).toHaveAttribute("aria-required", "true");
    }
    expect(current).toHaveAttribute("autocomplete", "current-password");
    expect(next).toHaveAttribute("autocomplete", "new-password");
  });

  it("signs in again with the new password, then loads /profiles in full", async () => {
    m.change.mockResolvedValue({ ok: true });
    m.signIn.mockResolvedValue({ error: null });
    document.cookie = signedOutHint(); // as a lookup that the password write signed out leaves it
    const before = Date.now();
    const user = setup();
    await submitChange(user);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.profiles()));
    expect(m.change).toHaveBeenCalledWith({ current: "old-password", next: "new-password", locale: "en" });
    expect(m.signIn).toHaveBeenCalledWith("credentials", { email: "ada@example.com", password: "new-password", redirect: false });
    expect(m.set).not.toHaveBeenCalled();
    // No "signed out" answer survives the sign-in: the hint is gone and the sign-in is noted (authHint.ts).
    expect(hasSignedOutHint(document.cookie)).toBe(false);
    expect(signedInSince(before)).toBe(true);
  });

  it.each([
    ["answers an error", () => m.signIn.mockResolvedValue({ error: "Invalid email or password" })],
    ["rejects", () => m.signIn.mockRejectedValue(new Error("offline"))],
  ])("loads /auth when the new sign-in %s", async (_name, arrange) => {
    m.change.mockResolvedValue({ ok: true });
    arrange();
    const user = setup();
    await submitChange(user);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.auth()));
  });

  it("puts wrongPassword on the current field and passwordTooShort on the new one, and stays usable", async () => {
    m.change.mockResolvedValueOnce({ error: "wrongPassword" }).mockResolvedValueOnce({ error: "passwordTooShort" });
    const user = setup();
    await submitChange(user);
    const wrong = await screen.findByText("That is not your current password.");
    const current = screen.getByLabelText(/^Current password/);
    expect(current).toHaveAttribute("aria-invalid", "true");
    expect((current.getAttribute("aria-describedby") ?? "").split(" ")).toContain(wrong.closest("[id]")!.id);
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Password must be at least 8 characters long")).toBeInTheDocument();
    expect(screen.queryByText("That is not your current password.")).toBeNull();
    expect(screen.getByLabelText(/^New password/)).toHaveAttribute("aria-invalid", "true");
    expect(m.signIn).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("puts passwordTooLong on the new field, in words a person can act on", async () => {
    m.change.mockResolvedValue({ error: "passwordTooLong" });
    const user = setup();
    await submitChange(user);
    expect(await screen.findByText(/^Password is too long\. Keep it within 72 characters/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Current password/)).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the throttle message as an alert", async () => {
    m.change.mockResolvedValue({ error: "tooManyAttempts" });
    const user = setup();
    await submitChange(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts. Try again later.");
  });

  it("shows a generic alert that never says the password is unchanged when the action throws", async () => {
    m.change.mockRejectedValue(new Error("password change failed"));
    const user = setup();
    await submitChange(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(FAILED);
    expect(m.signIn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("refreshes without a message on unauthenticated, and with one on noPassword", async () => {
    m.change.mockResolvedValueOnce({ error: "unauthenticated" }).mockResolvedValueOnce({ error: "noPassword" });
    const user = setup();
    await submitChange(user);
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account has no password yet. Set one here.");
    expect(m.refresh).toHaveBeenCalledTimes(2);
  });
});

describe("SecuritySection: set a password", () => {
  it("offers only a new password to an account without one, then signs in with it", async () => {
    m.set.mockResolvedValue({ ok: true });
    m.signIn.mockResolvedValue({ error: null });
    const user = setup(false);
    expect(screen.getByRole("form", { name: "Set a password" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Current password/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Change password" })).toBeNull();
    await user.type(screen.getByLabelText(/^New password/), "new-password");
    await user.click(screen.getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.profiles()));
    expect(m.set).toHaveBeenCalledWith({ next: "new-password", locale: "en" });
    expect(m.change).not.toHaveBeenCalled();
    expect(m.signIn).toHaveBeenCalledWith("credentials", { email: "ada@example.com", password: "new-password", redirect: false });
  });

  it("says so and refreshes when the account already has a password", async () => {
    m.set.mockResolvedValue({ error: "hasPassword" });
    const user = setup(false);
    await user.type(screen.getByLabelText(/^New password/), "new-password");
    await user.click(screen.getByRole("button", { name: "Set password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account already has a password. Enter it to change it.");
    expect(m.refresh).toHaveBeenCalled();
  });
});

describe("SecuritySection: sign out everywhere", () => {
  it("asks first, and does nothing when cancelled", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(screen.getByText("Sign out everywhere?")).toBeInTheDocument();
    expect(m.everywhere).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(m.everywhere).not.toHaveBeenCalled();
  });

  it("drops note drafts, ends every session, then signs this browser out to home", async () => {
    m.everywhere.mockResolvedValue({ ok: true });
    const user = setup();
    await confirmEverywhere(user);
    await waitFor(() => expect(m.signOut).toHaveBeenCalledWith({ callbackUrl: paths.home() }));
    expect(m.confirmDrop).toHaveBeenCalledWith("You have an unsaved note. Sign out and lose it?");
    expect(m.confirmDrop.mock.invocationCallOrder[0]).toBeLessThan(m.everywhere.mock.invocationCallOrder[0]);
    expect(assign).not.toHaveBeenCalled();
  });

  it("keeps the session when the user keeps an unsaved note", async () => {
    m.confirmDrop.mockReturnValue(false);
    const user = setup();
    await confirmEverywhere(user);
    expect(m.everywhere).not.toHaveBeenCalled();
    expect(m.signOut).not.toHaveBeenCalled();
  });

  it("shows an alert and stays signed in when the action throws", async () => {
    m.everywhere.mockRejectedValue(new Error("sign out everywhere failed"));
    const user = setup();
    await confirmEverywhere(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not sign you out, try again.");
    expect(m.signOut).not.toHaveBeenCalled();
  });

  it("still signs this browser out when the session was already dead, and falls back to a full load home", async () => {
    m.everywhere.mockResolvedValue({ error: "unauthenticated" });
    m.signOut.mockRejectedValue(new Error("network"));
    const user = setup();
    await confirmEverywhere(user);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
  });
});
