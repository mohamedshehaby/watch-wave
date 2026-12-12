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
    await submit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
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
});
