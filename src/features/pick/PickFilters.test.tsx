import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ user: undefined, isLoading: true }) }));
// React Aria's popover needs browser APIs jsdom lacks; the real Select is the signed-in harness's.
vi.mock("@/features/media/DiscoverFilters", () => ({
  ANY: "any",
  Filter: (p: { label: string; value: string; onSelect: (id: string) => void; children: React.ReactNode }) => (
    <select aria-label={p.label} value={p.value} onChange={(e) => p.onSelect(e.target.value)}>
      {p.children}
    </select>
  ),
  Option: (p: { id: string; children: string }) => <option value={p.id}>{p.children}</option>,
}));

import PickFilters from "@/features/pick/PickFilters";

describe("PickFilters", () => {
  it("pushes each change on top of the other filters, and 'any' removes one", async () => {
    render(<PickFilters query={{ type: "tv", genre: "Drama" }} genres={["Comedy", "Drama"]} hasServices />);
    await userEvent.selectOptions(screen.getByLabelText("Time"), "Up to 1h 30m");
    expect(push).toHaveBeenLastCalledWith("/pick?type=tv&time=90&genre=Drama");
    await userEvent.selectOptions(screen.getByLabelText("Genre"), "Comedy");
    expect(push).toHaveBeenLastCalledWith("/pick?type=tv&genre=Comedy");
    await userEvent.selectOptions(screen.getByLabelText("Type"), "Any type");
    expect(push).toHaveBeenLastCalledWith("/pick?genre=Drama");
    await userEvent.click(screen.getByRole("switch", { name: "On my services" }));
    expect(push).toHaveBeenLastCalledWith("/pick?type=tv&genre=Drama&services=mine");
    expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute("href", "/pick");
  });

  it("has no reset without filters, and links to the settings without services", () => {
    render(<PickFilters query={{}} genres={[]} hasServices={false} />);
    expect(screen.queryByRole("link", { name: "Reset filters" })).toBeNull();
    expect(screen.getByRole("link", { name: "Choose your services" })).toBeInTheDocument();
  });
});
