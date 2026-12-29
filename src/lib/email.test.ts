import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EMAIL_FROM, sendEmail } from "./email";

const message = {
  to: "ada@example.com",
  subject: "Reset your password",
  text: "Open https://x.test/auth/reset?token=SECRET-TOKEN",
};
const fetchMock = vi.fn();

function logged(...spies: ReturnType<typeof vi.spyOn>[]) {
  return JSON.stringify(spies.flatMap((s) => s.mock.calls));
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("logs a fixed line, never the token or address, and does not fetch when RESEND_API_KEY is unset", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await sendEmail(message)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith("email not sent: RESEND_API_KEY unset");
    expect(logged(info, log)).not.toMatch(/SECRET-TOKEN|ada@example/);
  });

  it("POSTs to Resend with the bearer key, the default sender and the message", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "");
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    expect(await sendEmail(message)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer re_test", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ from: DEFAULT_EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text });
    expect(DEFAULT_EMAIL_FROM).toContain("onboarding@resend.dev");
  });

  it("passes extra message headers on, and sends no headers field without them", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    await sendEmail({ ...message, headers: { "List-Unsubscribe": "<https://x.test/unsubscribe?u=u1&s=sig>" } });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).headers).toEqual({ "List-Unsubscribe": "<https://x.test/unsubscribe?u=u1&s=sig>" });
    // They are the message's headers, in the JSON body: the request's own headers do not change.
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: "Bearer re_test", "Content-Type": "application/json" });
    await sendEmail(message);
    expect(fetchMock.mock.calls[1][1].body).not.toContain("headers");
  });

  it("uses EMAIL_FROM when set", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Watch Wave <no-reply@mail.example.com>");
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    await sendEmail(message);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).from).toBe("Watch Wave <no-reply@mail.example.com>");
  });

  it("returns false and logs only the status on a non-OK response", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchMock.mockResolvedValue({ ok: false, status: 422 });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendEmail(message)).toBe(false);
    expect(err).toHaveBeenCalledWith("email send failed", { status: 422 });
    expect(logged(err)).not.toMatch(/SECRET-TOKEN|ada@example|re_test/);
  });

  it("returns false, never throws, when fetch rejects", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendEmail(message)).toBe(false);
    expect(logged(err)).not.toMatch(/SECRET-TOKEN|ada@example|re_test/);
  });
});
