import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockRefresh, mockDanger } = vi.hoisted(() => ({ mockRefresh: vi.fn(), mockDanger: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  return { ...actual, toast: { ...actual.toast, danger: mockDanger } };
});

import ExportButton from "./ExportButton";

const answer = (status: number, body = "{}", headers: Record<string, string> = {}) =>
  vi.fn().mockResolvedValue(new Response(body, { status, headers }));
const button = () => screen.getByRole("button", { name: "Download your data" });

let click: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = vi.fn();
  click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {});
  render(<ExportButton />);
});
afterEach(() => {
  vi.unstubAllGlobals();
  click.mockRestore();
});

describe("ExportButton", () => {
  it("fetches the export and saves it under the server's file name", async () => {
    const fetchMock = answer(200, '{"format":"watch-wave-library"}', {
      "Content-Disposition": 'attachment; filename="watch-wave-2026-12-05.json"',
    });
    vi.stubGlobal("fetch", fetchMock);
    const saved: HTMLAnchorElement[] = [];
    click.mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this);
    });
    await userEvent.setup().click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith("/api/export", { cache: "no-store" });
    expect(saved[0].download).toBe("watch-wave-2026-12-05.json");
    expect(saved[0].href).toBe("blob:export");
    expect(saved[0].isConnected).toBe(false);
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(await blob.text()).toBe('{"format":"watch-wave-library"}');
    expect(mockDanger).not.toHaveBeenCalled();
  });

  it("refreshes the page when signed out, so the page redirects to sign-in, and saves nothing", async () => {
    vi.stubGlobal("fetch", answer(401, '{"error":"unauthenticated"}'));
    await userEvent.setup().click(button());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(click).not.toHaveBeenCalled();
    expect(mockDanger).not.toHaveBeenCalled();
  });

  it.each([
    [429, "You've downloaded your data a lot in the last hour. Try again later."],
    [500, "Couldn't prepare your file. Try again."],
  ])("answers %i with a toast and saves nothing", async (status, message) => {
    vi.stubGlobal("fetch", answer(status, '{"error":"x"}'));
    await userEvent.setup().click(button());
    await waitFor(() => expect(mockDanger).toHaveBeenCalledWith(message));
    expect(click).not.toHaveBeenCalled();
  });

  it("toasts when the request itself fails, and can be pressed again", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const user = userEvent.setup();
    await user.click(button());
    await waitFor(() => expect(mockDanger).toHaveBeenCalledWith("Couldn't prepare your file. Try again."));
    await waitFor(() => expect(button()).not.toHaveAttribute("data-pending", "true"));
    await user.click(button());
    await waitFor(() => expect(mockDanger).toHaveBeenCalledTimes(2));
  });
});
