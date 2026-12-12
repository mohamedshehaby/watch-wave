import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { THEME_KEY } from "@/lib/theme";

const root = document.documentElement;

// jsdom has neither; React Aria's overlay and the `system` choice both need them.
function stubBrowser(systemDark: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-color-scheme") ? systemDark : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
}

async function choose(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Theme" }));
  const menu = await screen.findByRole("menu", { name: "Theme" });
  await user.click(within(menu).getByRole("menuitemradio", { name }));
}

beforeEach(() => stubBrowser(false));

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  root.className = "";
  root.removeAttribute("data-theme");
  root.style.colorScheme = "";
});

describe("ThemeSwitcher", () => {
  it("is one button named Theme, with no stored choice read as Dark", async () => {
    render(<ThemeSwitcher />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Theme" }));
    const menu = await screen.findByRole("menu", { name: "Theme" });
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["Dark", "Light", "System"]);
    expect(items.map((item) => item.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
  });

  it("stores and paints Light", async () => {
    render(<ThemeSwitcher />);
    await choose("Light");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    expect(root.classList.contains("light")).toBe(true);
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.style.colorScheme).toBe("light");
  });

  it("System paints what the system prefers", async () => {
    stubBrowser(true);
    render(<ThemeSwitcher />);
    await choose("System");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("system");
    expect(root.getAttribute("data-theme")).toBe("dark");
  });

  it("shows the stored choice as checked", async () => {
    window.localStorage.setItem(THEME_KEY, "light");
    render(<ThemeSwitcher />);
    // Heard on the closed button too, as its description; its name stays "Theme".
    expect(screen.getByRole("button", { name: "Theme" })).toHaveAccessibleDescription("Light");
    await userEvent.setup().click(screen.getByRole("button", { name: "Theme" }));
    const menu = await screen.findByRole("menu", { name: "Theme" });
    expect(within(menu).getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  });

  it("writes its name out in the mobile menu and keeps the same accessible name", () => {
    render(<ThemeSwitcher showLabel />);
    expect(screen.getByRole("button", { name: "Theme" })).toHaveTextContent("Theme");
  });
});
