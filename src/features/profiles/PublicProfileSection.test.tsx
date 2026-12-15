import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const getPublicProfile = vi.fn();
vi.mock("@/lib/actions/publicProfile", () => ({ getPublicProfile: () => getPublicProfile() }));
vi.mock("@/features/profiles/PublicProfileControl", () => ({
  default: ({ token }: { token: string | null }) => <div data-testid="control">{String(token)}</div>,
}));

import PublicProfileSection from "@/features/profiles/PublicProfileSection";

describe("PublicProfileSection", () => {
  it("is the #public-profile card, handing the stored token to the control", async () => {
    getPublicProfile.mockResolvedValue({ token: null });
    render(await PublicProfileSection());
    expect(screen.getByRole("heading", { level: 2, name: "Public profile" })).toHaveAttribute("id", "public-profile");
    expect(screen.getByTestId("control")).toHaveTextContent("null");
  });

  it("a failed read (an unmigrated database) keeps the page up: no control, one warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getPublicProfile.mockRejectedValue(new Error("relation does not exist"));
    render(await PublicProfileSection());
    expect(screen.queryByTestId("control")).not.toBeInTheDocument();
    expect(screen.getByText(/Couldn't load your public profile setting/)).toBeInTheDocument();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
