import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Biography from "@/features/people/Biography";

describe("Biography", () => {
  it("shows a placeholder when empty", () => {
    render(<Biography text="" />);
    expect(screen.getByText("No biography available.")).toBeInTheDocument();
  });

  it("renders short text without a toggle", () => {
    render(<Biography text="Short bio." />);
    expect(screen.getByText("Short bio.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("collapses long text and toggles", () => {
    const text = "a".repeat(50) + " " + "b".repeat(50);
    render(<Biography text={text} limit={40} />);
    expect(screen.getByText(/…$/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Read more" });
    fireEvent.click(button);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByText(/…$/)).toBeInTheDocument();
  });
});
