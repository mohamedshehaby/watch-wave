import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { mockSignIn } = vi.hoisted(() => ({ mockSignIn: vi.fn() }));
vi.mock("next-auth/react", () => ({ signIn: mockSignIn }));
const mockLanding = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/preferences", () => ({ getSignInLanding: mockLanding }));

import LoginForm from "./LoginForm";
import { paths } from "@/app/paths";
import { hasSignedOutHint, signedInSince, signedOutHint } from "@/lib/authHint";

const assign = vi.fn();

async function submit() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginForm />
    </QueryClientProvider>,
  );
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.type(screen.getByLabelText("Password"), "a-test-value");
  await user.click(screen.getByRole("button", { name: "Login" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockLanding.mockResolvedValue({ language: null, startPage: "home" });
  vi.stubGlobal("location", { assign });
});

describe("LoginForm", () => {
  // signIn rejects when the request never completes; the form used to stop spinning and say nothing.
  it("says so when the sign-in request itself fails", async () => {
    mockSignIn.mockRejectedValue(new TypeError("Failed to fetch"));
    await submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not reach the server. Check your connection and try again.",
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it.each(["Invalid email or password", "CredentialsSignin", "Email does not exist"])(
    "shows only the generic message for error %s",
    async (error) => {
      mockSignIn.mockResolvedValue({ ok: false, error });
      await submit();
      expect(await screen.findByText("Invalid email or password")).toBeTruthy();
      if (error !== "Invalid email or password") expect(screen.queryByText(error)).toBeNull();
      expect(assign).not.toHaveBeenCalled();
    },
  );

  it("tells a rate-limited user to wait, instead of the generic message", async () => {
    mockSignIn.mockResolvedValue({ ok: false, error: "Too many attempts. Try again in a few minutes." });
    await submit();
    expect(await screen.findByText("Too many attempts. Try again in a few minutes.")).toBeTruthy();
    expect(screen.queryByText("Invalid email or password")).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("links to the forgot-password page", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LoginForm />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe("/auth/forgot");
  });

  it("signs in without a redirect and loads home on success", async () => {
    mockSignIn.mockResolvedValue({ ok: true, error: null });
    document.cookie = signedOutHint(); // as a lookup that started signed out leaves it
    const before = Date.now();
    await submit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
    expect(hasSignedOutHint(document.cookie)).toBe(false);
    // And the sign-in is noted, for a lookup still on its way in another tab (authHint.ts).
    expect(signedInSince(before)).toBe(true);
    expect(mockSignIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ email: "ada@example.com", redirect: false }),
    );
  });

  it.each([
    [{ language: null, startPage: "watchlist" }, "/watchlist"],
    [{ language: "ar", startPage: "home" }, "/ar"],
    [{ language: "ar", startPage: "upcoming" }, "/ar/upcoming"],
    [{ language: "en", startPage: "upcoming" }, "/upcoming"],
  ])("lands on the saved start page in the saved language: %j -> %s", async (landing, href) => {
    mockSignIn.mockResolvedValue({ ok: true, error: null });
    mockLanding.mockResolvedValue(landing);
    await submit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(href));
    expect(mockLanding).toHaveBeenCalledTimes(1);
  });

  it("loads home in the page's language when the preferences cannot be read", async () => {
    mockSignIn.mockResolvedValue({ ok: true, error: null });
    mockLanding.mockRejectedValue(new Error("db down"));
    await submit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
  });

  it("never asks for the landing after a failed sign-in", async () => {
    mockSignIn.mockResolvedValue({ ok: false, error: "Invalid email or password" });
    await submit();
    await screen.findByRole("alert");
    expect(mockLanding).not.toHaveBeenCalled();
  });

  describe("checks before asking the server", () => {
    const mount = () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <LoginForm />
        </QueryClientProvider>,
      );
      return userEvent.setup();
    };

    // "ada" never gets this far: the browser's own type="email" check stops the submit, as it always did.
    it.each(["", "ada@example"])("refuses the email %j with the email message", async (email) => {
      const user = mount();
      if (email) await user.type(screen.getByLabelText("Email"), email);
      await user.type(screen.getByLabelText("Password"), "a-test-value");
      await user.click(screen.getByRole("button", { name: "Login" }));
      expect(await screen.findByText("Email must be a valid email address")).toBeTruthy();
      expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
      expect(mockSignIn).not.toHaveBeenCalled();
    });

    it.each(["", "short"])("refuses the password %j with the length message", async (password) => {
      const user = mount();
      await user.type(screen.getByLabelText("Email"), "ada@example.com");
      if (password) await user.type(screen.getByLabelText("Password"), password);
      await user.click(screen.getByRole("button", { name: "Login" }));
      expect(await screen.findByText("Password must be at least 8 characters long")).toBeTruthy();
      expect(mockSignIn).not.toHaveBeenCalled();
    });

    it("has no maximum: a password longer than new ones may be still reaches the server", async () => {
      mockSignIn.mockResolvedValue({ error: "Invalid email or password" });
      const user = mount();
      await user.type(screen.getByLabelText("Email"), "ada@example.com");
      await user.type(screen.getByLabelText("Password"), "x".repeat(100));
      await user.click(screen.getByRole("button", { name: "Login" }));
      await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("credentials", expect.objectContaining({ password: "x".repeat(100) })));
    });

    it("names each field's purpose for the browser and password managers", () => {
      mount();
      expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
      expect(screen.getByLabelText("Password").getAttribute("autocomplete")).toBe("current-password");
    });
  });
});
