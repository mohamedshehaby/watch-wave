import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import RatingStars from "./RatingStars";

const STAR = { name: /^Rate \d+ out of 10$/ };
const star = (n: number) => screen.getByRole("button", { name: `Rate ${n} out of 10` });

describe("RatingStars", () => {
  it("renders ten star buttons named 'Rate N out of 10' in order", () => {
    render(<RatingStars value={null} onSelect={() => {}} />);
    expect(
      screen.getAllByRole("button", STAR).map((b) => b.getAttribute("aria-label")),
    ).toEqual(Array.from({ length: 10 }, (_, i) => `Rate ${i + 1} out of 10`));
  });

  it("marks only the current value as pressed", () => {
    render(<RatingStars value={8} onSelect={() => {}} />);
    for (let n = 1; n <= 10; n++) {
      expect(star(n).getAttribute("aria-pressed")).toBe(String(n === 8));
    }
  });

  it("calls onSelect with the star's number", async () => {
    const onSelect = vi.fn();
    render(<RatingStars value={null} onSelect={onSelect} />);
    await userEvent.click(star(6));
    expect(onSelect).toHaveBeenCalledWith(6);
  });

  it("is operable from the keyboard", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<RatingStars value={null} onSelect={onSelect} />);
    await user.tab();
    expect(star(1)).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it("hides 'Clear rating' when there is no rating", () => {
    render(<RatingStars value={null} onSelect={() => {}} />);
    expect(screen.queryByRole("button", { name: "Clear rating" })).toBeNull();
  });

  it("calls onSelect(null) from 'Clear rating'", async () => {
    const onSelect = vi.fn();
    render(<RatingStars value={8} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Clear rating" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("disables every button when isDisabled", () => {
    render(<RatingStars value={8} onSelect={() => {}} isDisabled />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(11);
    buttons.forEach((b) => expect(b).toBeDisabled());
  });

  it("keeps star 1 on the left in a right-to-left page", () => {
    render(<RatingStars value={null} onSelect={() => {}} />);
    expect(screen.getByRole("group", { name: "Your rating" })).toHaveAttribute("dir", "ltr");
  });
});
