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
import { messages } from "@/i18n/messages";
import { hasSignedOutHint, signedInSince, signedOutHint } from "@/lib/authHint";

const assign = vi.fn();

async function fillAndSubmit() {
  const user = userEvent.setup();
  const view = render(<CreateAccountForm />);
  await user.type(screen.getByLabelText("Name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.type(screen.getByLabelText("Password"), "a-test-value");
  await user.click(screen.getByRole("button", { name: "Create Account" }));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  document.documentElement.lang = "en";
  vi.stubGlobal("location", { assign });
});

describe("CreateAccountForm submit", () => {
  it("does not sign in when the action fails (duplicate email)", async () => {
    mockCreateAccount.mockResolvedValue({
      errors: { _form: ["emailExists"] },
    });
    await fillAndSubmit();
    expect(await screen.findByText("Email already exists")).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("shows the rate-limit message and does not sign in", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { _form: ["tooManyAttempts"] } });
    await fillAndSubmit();
    expect(await screen.findByText("Too many attempts. Try again in a few minutes.")).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("signs in with the submitted credentials and goes to /welcome on success", async () => {
    mockCreateAccount.mockResolvedValue({ errors: {}, success: true });
    mockSignIn.mockResolvedValue({ ok: true });
    document.cookie = signedOutHint(); // as a lookup that started signed out leaves it
    const before = Date.now();
    await fillAndSubmit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(paths.welcome()));
    expect(mockSignIn).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({ email: "ada@example.com", redirect: false }),
    );
    expect(mockCreateAccount.mock.calls[0][2]).toBe("en");
    // No "signed out" answer survives the sign-in: the hint is gone and the sign-in is noted (authHint.ts).
    expect(hasSignedOutHint(document.cookie)).toBe(false);
    expect(signedInSince(before)).toBe(true);
  });

  it("on an Arabic page, asks for the email in Arabic and lands on the Arabic welcome page", async () => {
    document.documentElement.lang = "ar";
    mockCreateAccount.mockResolvedValue({ errors: {}, success: true });
    mockSignIn.mockResolvedValue({ ok: true });
    await fillAndSubmit();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/ar/welcome"));
    expect(mockCreateAccount.mock.calls[0][2]).toBe("ar");
  });

  it("shows the generic failure for the failed code", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { _form: ["failed"] } });
    await fillAndSubmit();
    expect(await screen.findByText("Could not create account. Please try again.")).toBeTruthy();
  });

  // The lost-response message quotes the refusal the retry will show, so the two must be the same words.
  it("quotes the Arabic 'email exists' message inside the Arabic lost-response message", () => {
    const { signUp, errors } = messages.ar.auth.client;
    expect(signUp.unconfirmed).toContain(`«${errors.emailExists}»`);
    expect(signUp.unconfirmed).toContain("<link>");
  });

  // A rejected action (offline, a 500, a stale deployment, Next refusing the request's origin) used to
  // escape the form and replace the whole app with Next's blank "This page couldn't load".
  it("shows a message in the form, without crashing, when the action itself rejects", async () => {
    mockCreateAccount.mockRejectedValue(new Error("Failed to fetch"));
    await fillAndSubmit();
    expect((await screen.findByRole("alert")).textContent).toContain("We could not confirm that your account was created.");
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  // The server may have created the account and only the response was lost, so the form must not claim
  // that nothing was created, and it says what to do when the retry answers "Email already exists".
  it("does not claim no account was created when the response was lost, and points to sign-in and the reset", async () => {
    mockCreateAccount.mockRejectedValue(new TypeError("Failed to fetch"));
    await fillAndSubmit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      'We could not confirm that your account was created. Reload the page and try again. If it then says "Email already exists", sign in or reset your password.',
    );
    expect(alert.textContent).not.toMatch(/no account was created/i);
    expect(screen.getByRole("link", { name: "reset your password" }).getAttribute("href")).toBe(paths.forgotPassword());
  });

  it("never shows the reset link for an ordinary refusal", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { _form: ["emailExists"] } });
    await fillAndSubmit();
    expect(await screen.findByText("Email already exists")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("never puts the password back after a refused attempt", async () => {
    mockCreateAccount.mockResolvedValue({ errors: { name: ["nameTooShort"] } });
    const { container } = await fillAndSubmit();
    expect(await screen.findByText("Enter your name")).toBeTruthy();
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
    expect(container.innerHTML).not.toContain("a-test-value");
  });

  // The reported bug: a field error from the server became a native "Invalid value." on the input, which
  // the browser enforces before submitting, so after one refused attempt the button never sent anything again.
  it("can be submitted again after the server refused a field", async () => {
    mockCreateAccount.mockResolvedValueOnce({ errors: { name: ["nameTooShort"] } });
    mockCreateAccount.mockResolvedValueOnce({ errors: { _form: ["emailExists"] } });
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
    mockCreateAccount.mockResolvedValue({ errors: { password: ["passwordTooShort"] } });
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

  it("names each field's purpose for the browser and password managers", () => {
    render(<CreateAccountForm />);
    expect(screen.getByLabelText("Name").getAttribute("autocomplete")).toBe("name");
    expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
    expect(screen.getByLabelText("Password").getAttribute("autocomplete")).toBe("new-password");
  });
});
