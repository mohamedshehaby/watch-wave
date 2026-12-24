import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Navbar from "@/components/Navbar";

// createElement: a JSX anchor to a page is (rightly) refused by the linter outside tests' stand-ins.
vi.mock("@/components/NavbarAuthAvatar", () => ({ default: () => createElement("a", { href: "/auth" }, "Sign In") }));
vi.mock("@/features/search/CommandPalette", () => ({ default: () => null }));
vi.mock("@/features/search/SearchBox", () => ({ default: () => <input aria-label="Search" /> }));
vi.mock("@/components/ThemeSwitcher", () => ({ default: () => null }));
vi.mock("@/components/LanguageSwitcher", () => ({ default: () => null }));

// The layout's order: skip link, bar, main, footer, all siblings.
function page() {
  return render(
    <>
      <a href="#main">Skip to main content</a>
      <Navbar />
      <main id="main">
        <button type="button">A card</button>
      </main>
      <footer>Credits</footer>
      <div data-testid="toasts" />
    </>,
  );
}

const toggle = () => screen.getByRole("button", { name: /navigation menu/ });

describe("Navbar", () => {
  it("is a banner holding one named navigation landmark, with the toggle and Sign In inside it", () => {
    page();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(screen.getByRole("banner")).toContainElement(nav);
    // The behavior harness selects `nav button[aria-controls]` and `nav a[href="/auth"]`.
    expect(nav).toContainElement(toggle());
    expect(nav.querySelector('a[href="/auth"]')).not.toBeNull();
  });

  it("the toggle is a disclosure (not also a toggle button), shows a focus ring and is not inside a list", () => {
    page();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).not.toHaveAttribute("aria-pressed");
    expect(toggle().className).toMatch(/focus-visible:ring-2/);
    expect(toggle().closest("ul")).toBeNull();
  });

  it("makes the page under the open menu inert, and gives it back on close", async () => {
    const user = userEvent.setup();
    page();
    const covered = [screen.getByRole("link", { name: "Skip to main content" }), screen.getByRole("main"), screen.getByText("Credits")];

    await user.click(toggle());
    const menu = document.getElementById("navbar-mobile-menu")!;
    expect(screen.getByRole("navigation", { name: "Main" })).toContainElement(menu);
    expect(menu.tagName).toBe("UL");
    for (const element of covered) expect(element).toHaveAttribute("inert");
    expect(screen.getByRole("banner")).not.toHaveAttribute("inert");
    expect(screen.getByTestId("toasts")).not.toHaveAttribute("inert");

    await user.click(toggle());
    for (const element of covered) expect(element).not.toHaveAttribute("inert");
  });

  it("Escape closes the menu and returns focus to the toggle", async () => {
    const user = userEvent.setup();
    page();
    await user.click(toggle());
    screen.getByRole("textbox", { name: "Search" }).focus();

    await user.keyboard("{Escape}");
    expect(document.getElementById("navbar-mobile-menu")).toBeNull();
    expect(toggle()).toHaveFocus();
    expect(screen.getByRole("main")).not.toHaveAttribute("inert");
  });
});
