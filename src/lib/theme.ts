/**
 * Light and dark mode. The visitor's choice lives only in localStorage (`ww:theme`); the server always renders
 * `<html class="dark" data-theme="dark">` and `THEME_SCRIPT`, inline in `<head>`, corrects it before first paint.
 */
export const THEME_KEY = "ww:theme";
export const THEME_CHOICES = ["dark", "light", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = "dark" | "light";

const SYSTEM_DARK = "(prefers-color-scheme: dark)";

/** Anything but `light` or `system` (nothing stored, a damaged value) is dark, the default. */
export function parseTheme(raw: unknown): ThemeChoice {
  return raw === "light" || raw === "system" ? raw : "dark";
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

/**
 * The same rules as `parseTheme` + `resolveTheme` + `paintTheme`, as the string the root layout inlines (it runs
 * before any module loads). theme.test.ts runs it against those functions for every stored value.
 */
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}"),t=c==="light"?"light":c==="system"?(matchMedia("${SYSTEM_DARK}").matches?"dark":"light"):"dark",e=document.documentElement;e.classList.remove("dark","light");e.classList.add(t);e.setAttribute("data-theme",t);e.style.colorScheme=t}catch(_){}})()`;

// A choice that could not be stored (private mode, storage full): it holds until the page is left.
let unsaved: ThemeChoice | null = null;

/** The stored choice; dark when storage is unavailable (private mode, blocked cookies). */
export function readThemeChoice(): ThemeChoice {
  if (unsaved) return unsaved;
  try {
    return parseTheme(window.localStorage.getItem(THEME_KEY));
  } catch {
    return "dark";
  }
}

function systemDark(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(SYSTEM_DARK).matches;
}

/** Puts the resolved theme on `<html>`: the class and `data-theme` HeroUI reads, and `color-scheme`. */
export function paintTheme(choice: ThemeChoice): void {
  const theme = resolveTheme(choice, systemDark());
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(theme);
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
}

const listeners = new Set<() => void>();

/** Stores the choice (best effort), paints it and tells every mounted switcher. */
export function setThemeChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_KEY, choice);
    unsaved = null;
  } catch {
    unsaved = choice;
  }
  paintTheme(choice);
  listeners.forEach((listener) => listener());
}

/**
 * For `useSyncExternalStore`. Also keeps the page in step with what it cannot see happen: another tab changing the
 * choice, and the system switching between light and dark while the choice is `system`.
 */
export function subscribeToTheme(listener: () => void): () => void {
  const repaint = () => {
    paintTheme(readThemeChoice());
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_KEY) repaint();
  };
  const media = typeof window.matchMedia === "function" ? window.matchMedia(SYSTEM_DARK) : null;

  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  media?.addEventListener("change", repaint);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener("change", repaint);
  };
}
