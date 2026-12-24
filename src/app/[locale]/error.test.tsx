import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PageError from "./error";

describe("the root error boundary", () => {
  it("says the page could not load and retries on the button", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    render(<PageError error={new Error("tmdb 503")} retry={retry} />);
    expect(screen.getByText("Could not load this page right now.")).toBeTruthy();
    expect(screen.queryByText(/tmdb 503/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
