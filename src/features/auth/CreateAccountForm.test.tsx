import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockCreateAccount, mockSignIn } = vi.hoisted(() => ({
  mockCreateAccount: vi.fn(),
  mockSignIn: vi.fn(),
}));

vi.mock("@/lib/actions", () => ({ createAccount: mockCreateAccount }));
vi.mock("next-auth/react", () => ({ signIn: mockSignIn }));

import CreateAccountForm from "./CreateAccountForm";
import { paths } from "@/app/paths";
import { TOO_MANY_ATTEMPTS } from "@/lib/authSchemas";

const assign = vi.fn();

async function fillAndSubmit() {
  const user = userEvent.setup();
  render(<CreateAccountForm />);
  await user.type(screen.getByLabelText("Name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.type(screen.getByLabelText("Password"), "a-test-value");
  await user.click(screen.getByRole("button", { name: "Create Account" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("location", { assign });
});

describe("CreateAccountForm submit", () => {
  it("does not sign in when the action fails (duplicate email)", async () => {
    mockCreateAccount.mockResolvedValue({
      errors: { _form: ["Email already exists"] },
    });
    await fillAndSubmit();
    expect(await screen.findByText("Email already exists")).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("shows the rate-limit message and does not sign in", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { _form: [TOO_MANY_ATTEMPTS] } });
    await fillAndSubmit();
    expect(await screen.findByText(TOO_MANY_ATTEMPTS)).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("signs in with the submitted credentials and goes home on success", async () => {
    mockCreateAccount.mockResolvedValue({ errors: {}, success: true });
    mockSignIn.mockResolvedValue({ ok: true });
    await fillAndSubmit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.home()));
    expect(mockSignIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ email: "ada@example.com", redirect: false }),
    );
  });

  // A rejected action (offline, a 500, a stale deployment, Next refusing the request's origin) used to
  // escape the form and replace the whole app with Next's blank "This page couldn't load".
  it("shows a message in the form, without crashing, when the action itself rejects", async () => {
    mockCreateAccount.mockRejectedValue(new Error("Failed to fetch"));
    await fillAndSubmit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not reach the server, so no account was created. Reload the page and try again.",
    );
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  // The reported bug: a field error from the server became a native "Invalid value." on the input, which
  // the browser enforces before submitting, so after one refused attempt the button never sent anything again.
  it("can be submitted again after the server refused a field", async () => {
    mockCreateAccount.mockResolvedValueOnce({ errors: { name: ["Enter your name"] } });
    mockCreateAccount.mockResolvedValueOnce({ errors: { _form: ["Email already exists"] } });
    await fillAndSubmit();
    expect(await screen.findByText("Enter your name")).toBeTruthy();
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    expect(name.validity.valid).toBe(true);
    const user = userEvent.setup();
    await user.clear(name);
    await user.type(name, "Ada");
    await user.type(screen.getByLabelText("Password"), "a-test-value");
    await user.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Email already exists")).toBeTruthy();
    expect(mockCreateAccount).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Enter your name")).toBeNull();
  });

  it("keeps the typed name and email after a refused attempt", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { password: ["Password must be at least 8 characters long"] } });
    await fillAndSubmit();
    expect(await screen.findByText("Password must be at least 8 characters long")).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ada Lovelace");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ada@example.com");
  });

  it("asks the user to sign in, without crashing, when sign-in rejects", async () => {
    mockCreateAccount.mockResolvedValue({ errors: {}, success: true });
    mockSignIn.mockRejectedValue(new Error("network"));
    await fillAndSubmit();
    expect(await screen.findByText("Account created. Please sign in.")).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ["an error", { ok: false, error: "CredentialsSignin" }],
    ["an undefined result", undefined],
  ])("asks the user to sign in when sign-in returns %s", async (_l, result) => {
    mockCreateAccount.mockResolvedValue({ errors: {}, success: true });
    mockSignIn.mockResolvedValue(result);
    await fillAndSubmit();
    expect(
      await screen.findByText("Account created. Please sign in."),
    ).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });
});
