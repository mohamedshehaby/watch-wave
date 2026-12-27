import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  SESSION_REFRESHED_KEY, SESSION_REFRESH_MS, SIGNED_IN_AT_KEY, SIGNED_OUT_COOKIE, clearSignedOutHint, hasSignedOutHint, noteSignIn,
  sessionRefreshDue, signedInSince, signedOutHint,
} from "@/lib/authHint";

const getCurrentUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queries/apiAuth", () => ({ getCurrentUser }));

import { useCurrentUser } from "@/hooks/useCurrentUser";

const fetchMock = vi.fn(async () => new Response("{}"));
const store = new Map<string, string>();

function hook() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, ...renderHook(() => useCurrentUser(), { wrapper }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  document.cookie = clearSignedOutHint();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks(); // the clock, where a test moved it
});

describe("the hint rules", () => {
  it("finds the signed-out cookie among others, and only with the value 1", () => {
    expect(hasSignedOutHint("")).toBe(false);
    expect(hasSignedOutHint(`a=b; ${SIGNED_OUT_COOKIE}=1; c=d`)).toBe(true);
    expect(hasSignedOutHint(`${SIGNED_OUT_COOKIE}=`)).toBe(false);
    expect(hasSignedOutHint(`x${SIGNED_OUT_COOKIE}=1`)).toBe(false);
  });

  it("the cookie the route sends deletes the one the browser wrote", () => {
    document.cookie = signedOutHint();
    expect(hasSignedOutHint(document.cookie)).toBe(true);
    document.cookie = clearSignedOutHint();
    expect(hasSignedOutHint(document.cookie)).toBe(false);
  });

  it("a session refresh is due when none is recorded, the record is unreadable, or a day has passed", () => {
    const now = 1_800_000_000_000;
    expect(sessionRefreshDue(null, now)).toBe(true);
    expect(sessionRefreshDue("nonsense", now)).toBe(true);
    expect(sessionRefreshDue(String(now - SESSION_REFRESH_MS), now)).toBe(true);
    expect(sessionRefreshDue(String(now - SESSION_REFRESH_MS + 1), now)).toBe(false);
    // The clock was once set ahead: not "never due".
    expect(sessionRefreshDue(String(now + 400 * SESSION_REFRESH_MS), now)).toBe(true);
  });

  it("a sign-in is noted with its time: an answer asked for before it is out of date, one asked after it is not", () => {
    const signIn = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(signIn);
    expect(signedInSince(signIn - 1000)).toBe(false); // none noted
    document.cookie = signedOutHint();
    noteSignIn();
    expect(hasSignedOutHint(document.cookie)).toBe(false);
    expect(store.get(SIGNED_IN_AT_KEY)).toBe(String(signIn));

    clock.mockReturnValue(signIn + 3000); // the late answer arrives
    expect(signedInSince(signIn - 1000)).toBe(true);
    expect(signedInSince(signIn)).toBe(true); // the same millisecond: asked again, not trusted
    expect(signedInSince(signIn + 1)).toBe(false);

    // A note from the future (the clock was once ahead) is no sign-in, nor is anything that is not a time.
    clock.mockReturnValue(signIn - 500);
    expect(signedInSince(signIn - 1000)).toBe(false);
    store.set(SIGNED_IN_AT_KEY, "nonsense");
    expect(signedInSince(0)).toBe(false);
  });

  it("without storage the sign-in is not noted, but nothing throws and the hint is still deleted", () => {
    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    document.cookie = signedOutHint();
    expect(() => noteSignIn()).not.toThrow();
    expect(hasSignedOutHint(document.cookie)).toBe(false);
    expect(signedInSince(0)).toBe(false);
  });
});

describe("useCurrentUser", () => {
  it("holds the loading state on the first render, whatever is known (React #418)", () => {
    document.cookie = signedOutHint();
    const { result } = hook();
    expect(result.current).toEqual({ user: undefined, isLoading: true, error: null });
  });

  it("signed out: asks the server once, then remembers it and asks no more", async () => {
    getCurrentUser.mockResolvedValue(null);
    const first = hook();
    await waitFor(() => expect(first.result.current).toEqual({ user: null, isLoading: false, error: null }));
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    expect(hasSignedOutHint(document.cookie)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    // The next page view: a new query cache.
    const second = hook();
    await waitFor(() => expect(second.result.current).toEqual({ user: null, isLoading: false, error: null }));
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it("asks again once the hint is gone, which is what any /api/auth response does", async () => {
    document.cookie = signedOutHint();
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const before = hook();
    await waitFor(() => expect(before.result.current.isLoading).toBe(false));
    expect(getCurrentUser).not.toHaveBeenCalled();

    document.cookie = clearSignedOutHint();
    const after = hook();
    await waitFor(() => expect(after.result.current.user).toEqual({ id: "u1" }));
    expect(hasSignedOutHint(document.cookie)).toBe(false);
  });

  it("a control that learns the session ended refetches, and the hint follows the answer", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const { client, result } = hook();
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    getCurrentUser.mockResolvedValue(null);
    await client.invalidateQueries({ queryKey: ["user"] });
    await waitFor(() => expect(result.current.user).toBeNull());
    expect(hasSignedOutHint(document.cookie)).toBe(true);
  });

  // The race the sign-in forms cannot win alone: this tab asked while signed out, another tab signed in, and
  // this tab's "signed out" arrives after that form deleted the hint for the last time.
  it("another tab signs in while the lookup is on its way: the late \"signed out\" is not kept, the server is asked again", async () => {
    let answer!: (user: null) => void;
    getCurrentUser
      .mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }))
      .mockResolvedValueOnce({ id: "u1" });
    const { result } = hook();
    await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
    noteSignIn(); // the other tab's form: the same cookies and the same storage
    answer(null);
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(hasSignedOutHint(document.cookie)).toBe(false);
  });

  it("asks again once only: a second \"signed out\" is the answer, and is remembered", async () => {
    let answer!: (user: null) => void;
    getCurrentUser.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; })).mockResolvedValue(null);
    const { result } = hook();
    await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
    noteSignIn();
    answer(null);
    await waitFor(() => expect(result.current).toEqual({ user: null, isLoading: false, error: null }));
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(hasSignedOutHint(document.cookie)).toBe(true);
  });

  it("a sign-in noted before the question was asked changes nothing: one lookup, and the hint is written", async () => {
    store.set(SIGNED_IN_AT_KEY, String(Date.now() - 1));
    getCurrentUser.mockResolvedValue(null);
    const { result } = hook();
    await waitFor(() => expect(result.current).toEqual({ user: null, isLoading: false, error: null }));
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    expect(hasSignedOutHint(document.cookie)).toBe(true);
  });

  it("signed in: one request a page view, plus the session refresh at most once a day", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const first = hook();
    await waitFor(() => expect(first.result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/session");

    const second = hook();
    await waitFor(() => expect(second.result.current.user).toEqual({ id: "u1" }));
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    store.set(SESSION_REFRESHED_KEY, String(Date.now() - SESSION_REFRESH_MS - 1));
    const nextDay = hook();
    await waitFor(() => expect(nextDay.result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a failed lookup is an error, never a remembered sign-out", async () => {
    getCurrentUser.mockRejectedValue(new Error("db down"));
    const { result } = hook();
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(hasSignedOutHint(document.cookie)).toBe(false);
  });

  it("a tab that is never reloaded gets its daily refresh when it is returned to, and only while signed in", async () => {
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const { client, result } = hook();
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(1); // not due yet
    store.set(SESSION_REFRESHED_KEY, String(Date.now() - SESSION_REFRESH_MS - 1));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    getCurrentUser.mockResolvedValue(null);
    await client.invalidateQueries({ queryKey: ["user"] });
    await waitFor(() => expect(result.current.user).toBeNull());
    store.set(SESSION_REFRESHED_KEY, String(Date.now() - SESSION_REFRESH_MS - 1));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a record from the future (the clock was once ahead) is due, and is replaced", async () => {
    store.set(SESSION_REFRESHED_KEY, String(Date.now() + 400 * SESSION_REFRESH_MS));
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const { result } = hook();
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Number(store.get(SESSION_REFRESHED_KEY))).toBeLessThanOrEqual(Date.now());
  });

  // The module is one page load for this whole file, and the record a refresh leaves in its memory when storage
  // did not keep it outlives the test. So each of the two tests below runs days away from the other's record.
  it("without storage the session is still refreshed, once per page load", async () => {
    const blocked = () => { throw new Error("blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * SESSION_REFRESH_MS);
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const { result } = hook();
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("storage that can be read but not written: once per page load too, not on every return to the tab", async () => {
    const start = Date.now() + 4 * SESSION_REFRESH_MS;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    // A full quota, or an old private mode: the old record stays readable and can never be replaced.
    store.set(SESSION_REFRESHED_KEY, String(start - 2 * SESSION_REFRESH_MS));
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: () => { throw new Error("QuotaExceededError"); },
    });
    getCurrentUser.mockResolvedValue({ id: "u1" });
    const { result } = hook();
    await waitFor(() => expect(result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The next page view of the same page load (a client-side navigation).
    const next = hook();
    await waitFor(() => expect(next.result.current.user).toEqual({ id: "u1" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The tab is still open a day later: its daily refresh, once.
    clock.mockReturnValue(start + SESSION_REFRESH_MS - 1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(start + SESSION_REFRESH_MS);
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
