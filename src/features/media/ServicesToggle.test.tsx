import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: vi.fn() }));

import { useCurrentUser } from "@/hooks/useCurrentUser";
import ServicesToggle from "@/features/media/ServicesToggle";

const signedIn = (watchRegion: string | null, watchProviderIds: number[]) =>
  vi.mocked(useCurrentUser).mockReturnValue({
    user: { id: "u1", watchRegion, watchProviderIds },
    isLoading: false,
    error: null,
  } as never);

const hrefs = { onHref: "/movies/genre/28?services=mine", offHref: "/movies/genre/28" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ServicesToggle", () => {
  it("leaves an empty container while the session loads and when signed out", () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: undefined, isLoading: true, error: null } as never);
    const { container, rerender } = render(<ServicesToggle on={false} {...hrefs} />);
    expect(container).toBeEmptyDOMElement();

    vi.mocked(useCurrentUser).mockReturnValue({ user: null, isLoading: false, error: null } as never);
    rerender(<ServicesToggle on {...hrefs} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["no country", null, []],
    ["a country and no services", "GB", []],
    ["ids without a country", null, [8]],
  ])("links to the settings when the user has %s", (_label, region, ids) => {
    signedIn(region, ids);
    const { container } = render(<ServicesToggle on={false} {...hrefs} />);
    expect(screen.getByRole("link", { name: "Choose your services" })).toHaveAttribute("href", "/profiles#where-to-watch");
    expect(container.querySelector('[data-filter="services"]')).not.toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("with services, switches on to onHref and credits JustWatch", async () => {
    signedIn("GB", [8]);
    const { container } = render(<ServicesToggle on={false} {...hrefs} />);
    const toggle = screen.getByRole("switch", { name: "On my services" });
    expect(toggle).not.toBeChecked();
    expect(container.querySelector('[data-filter="services"]')).toContainElement(toggle);
    expect(screen.getByText("Data by JustWatch")).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(push).toHaveBeenCalledWith(hrefs.onHref);
  });

  it("switches off to offHref", async () => {
    signedIn("GB", [8]);
    render(<ServicesToggle on {...hrefs} />);
    const toggle = screen.getByRole("switch", { name: "On my services" });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(push).toHaveBeenCalledWith(hrefs.offHref);
  });

  it("trusts a server-known hasServices without waiting for the session (the Watchlist page)", () => {
    vi.mocked(useCurrentUser).mockReturnValue({ user: undefined, isLoading: true, error: null } as never);
    const { rerender } = render(<ServicesToggle on={false} {...hrefs} hasServices />);
    expect(screen.getByRole("switch", { name: "On my services" })).toBeInTheDocument();
    rerender(<ServicesToggle on={false} {...hrefs} hasServices={false} />);
    expect(screen.getByRole("link", { name: "Choose your services" })).toBeInTheDocument();
  });
});
