// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseTheme,
  readThemeChoice,
  resolveTheme,
  setThemeChoice,
  subscribeToTheme,
  THEME_KEY,
  THEME_SCRIPT,
} from "@/lib/theme";

function stubSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", () => media);
  return {
    set(next: boolean) {
      media.matches = next;
      listeners.forEach((fn) => fn());
    },
  };
}

const root = document.documentElement;
const painted = () => ({
  dark: root.classList.contains("dark"),
  light: root.classList.contains("light"),
  data: root.getAttribute("data-theme"),
  scheme: root.style.colorScheme,
});
const expected = (theme: "dark" | "light") => ({
  dark: theme === "dark",
  light: theme === "light",
  data: theme,
  scheme: theme,
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  root.className = "dark";
  root.setAttribute("data-theme", "dark");
  root.style.colorScheme = "";
});

describe("parseTheme", () => {
  it("keeps the three choices and makes anything else dark", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("system")).toBe("system");
    for (const raw of [null, undefined, "", "Light", "auto", 1, {}]) expect(parseTheme(raw)).toBe("dark");
  });
});

describe("resolveTheme", () => {
  it("follows the system only for `system`", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("THEME_SCRIPT", () => {
  it.each([null, "dark", "light", "system", "garbage"])("paints what the rules say for a stored %s", (stored) => {
    for (const systemDark of [true, false]) {
      stubSystem(systemDark);
      window.localStorage.clear();
      if (stored !== null) window.localStorage.setItem(THEME_KEY, stored);
      root.className = "dark";
      new Function(THEME_SCRIPT)();
      expect(painted()).toEqual(expected(resolveTheme(parseTheme(stored), systemDark)));
    }
  });

  it("leaves the server's dark page alone when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked");
      },
    });
    new Function(THEME_SCRIPT)();
    expect(root.classList.contains("dark")).toBe(true);
    expect(readThemeChoice()).toBe("dark");
  });
});

describe("setThemeChoice and subscribeToTheme", () => {
  it("stores, paints and notifies", () => {
    stubSystem(true);
    const listener = vi.fn();
    const stop = subscribeToTheme(listener);
    setThemeChoice("light");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    expect(readThemeChoice()).toBe("light");
    expect(painted()).toEqual(expected("light"));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    setThemeChoice("dark");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("follows the system live while the choice is system, and never otherwise", () => {
    const system = stubSystem(true);
    const stop = subscribeToTheme(() => {});
    setThemeChoice("system");
    expect(painted()).toEqual(expected("dark"));
    system.set(false);
    expect(painted()).toEqual(expected("light"));
    setThemeChoice("dark");
    system.set(false);
    expect(painted()).toEqual(expected("dark"));
    stop();
  });

  it("adopts a choice made in another tab", () => {
    stubSystem(false);
    const listener = vi.fn();
    const stop = subscribeToTheme(listener);
    window.localStorage.setItem(THEME_KEY, "light");
    window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY }));
    expect(painted()).toEqual(expected("light"));
    expect(listener).toHaveBeenCalled();
    stop();
  });

  it("still paints when the choice cannot be stored", () => {
    stubSystem(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    setThemeChoice("light");
    expect(painted()).toEqual(expected("light"));
    // The menu's checkmark and the next storage or system event must agree with what is on screen.
    expect(readThemeChoice()).toBe("light");
    vi.restoreAllMocks();
    setThemeChoice("dark");
    expect(readThemeChoice()).toBe("dark");
  });
});
