import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NetworkRow from "@/features/series/NetworkRow";
import type { Network } from "@/lib/types";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

const netflix: Network = { id: 213, name: "Netflix", logoPath: "/netflix.png" };

describe("NetworkRow", () => {
  it("renders nothing without networks", () => {
    const { container } = render(<NetworkRow networks={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links each network's logo to its network page", () => {
    render(<NetworkRow networks={[netflix]} />);
    const link = screen.getByRole("link", { name: "Netflix" });
    expect(link).toHaveAttribute("href", "/networks/213");
    expect(screen.getByRole("img", { name: "Netflix" })).toHaveAttribute(
      "src", "https://image.tmdb.org/t/p/w185/netflix.png",
    );
  });

  it("falls back to the name when a network has no logo", () => {
    render(<NetworkRow networks={[{ id: 7, name: "No Logo TV", logoPath: null }]} />);
    const link = screen.getByRole("link", { name: "No Logo TV" });
    expect(link).toHaveAttribute("href", "/networks/7");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("renders every network in order", () => {
    render(<NetworkRow networks={[netflix, { id: 49, name: "HBO", logoPath: null }]} />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/networks/213", "/networks/49",
    ]);
  });
});
