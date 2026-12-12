import React from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

// HeroUI ships some accessible names as English literals that no locale reaches (React Aria's own
// strings follow the I18nProvider in AriaRouterProvider; these do not). Each one is passed from
// `common.a11y` instead. This file renders in Arabic so a label left to HeroUI shows up in English.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ user: null, isLoading: true }) }));

import { toast } from "@heroui/react";
import NavbarAuthAvatar from "@/components/NavbarAuthAvatar";
import TrendingToggle from "@/features/media/TrendingToggle";
import { ServicesPicker } from "@/features/profiles/WhereToWatchPickers";
import { ToastProvider } from "@/providers/providers";

const HEROUI = path.join(process.cwd(), "node_modules/@heroui/react/dist/components");
const SRC = path.join(process.cwd(), "src");

function walk(dir: string, keep: (file: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) walk(file, keep, out);
    else if (keep(file)) out.push(file);
  }
  return out;
}

beforeAll(() => {
  // React Aria's Tabs and the toast region need these; jsdom has neither (as in TrendingToggle.test.tsx).
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

describe("HeroUI's built-in English labels", () => {
  it("are the ones this file covers (a HeroUI upgrade that adds one fails here)", () => {
    const found = new Set<string>();
    for (const file of walk(HEROUI, (f) => f.endsWith(".js"))) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        const literal = /"aria-label":\s*(.*)$|children \|\| (".*")/.exec(line);
        if (!literal) continue;
        for (const [, text] of Array.from((literal[1] ?? literal[2]).matchAll(/"([^"]+)"/g))) found.add(text);
        if (/`[^`]*`/.test(literal[1] ?? "")) found.add(/`([^`]*)`/.exec(literal[1])![1]);
      }
    }
    expect(Array.from(found).sort()).toEqual(
      [
        "${monthYear}, year selector", // Calendar's year picker: not used
        "Clear selection", // Autocomplete.ClearButton: not used
        "Close", // CloseButton: Modal.CloseTrigger, SearchField.ClearButton, Toast.CloseButton
        "Loading", // Spinner
        "No results found", // EmptyState without children
        "Remove tag", // Tag's remove button
        "Scroll tabs down", // vertical Tabs: not used
        "Scroll tabs left",
        "Scroll tabs right",
        "Scroll tabs up", // vertical Tabs: not used
        "pagination", // Pagination: components/Pagination.tsx labels it
      ].sort(),
    );
  });

  it("are never left to HeroUI by code under src/", () => {
    const LABELLED = /<(Spinner|CloseButton|Modal\.CloseTrigger|AlertDialog\.CloseTrigger|Drawer\.CloseTrigger|SearchField\.ClearButton|Autocomplete\.ClearButton|Tag\.RemoveButton|Toast\.CloseButton|HeroUiPagination)(?=[\s/>])([^>]*)>/g;
    const wrong: string[] = [];
    for (const file of walk(SRC, (f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))) {
      const source = readFileSync(file, "utf8");
      const where = path.relative(SRC, file);
      for (const [tag, name, attributes] of Array.from(source.matchAll(LABELLED))) {
        if (!/aria-label=/.test(attributes)) wrong.push(`${where}: <${name}> without aria-label (${tag.slice(0, 60)})`);
      }
      if (/<Toast\.Provider\s*\/>/.test(source)) wrong.push(`${where}: <Toast.Provider /> renders HeroUI's "Close"`);
      if (/<EmptyState\s*\/>/.test(source)) wrong.push(`${where}: <EmptyState /> renders "No results found"`);
      if (/<TagGroup\b[^>]*onRemove/.test(source) && !/<Tag\.RemoveButton\b/.test(source)) {
        wrong.push(`${where}: a removable TagGroup without <Tag.RemoveButton aria-label>`);
      }
      if (/<Tabs\.ListContainer\b/.test(source) && where !== path.join("components", "TabsListContainer.tsx")) {
        wrong.push(`${where}: <Tabs.ListContainer> (use components/TabsListContainer)`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("HeroUI parts in Arabic", () => {
  it("names the spinner", () => {
    render(<NavbarAuthAvatar />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-label", "جارٍ التحميل");
  });

  it("names the tab strip's scroll buttons by the side they scroll to", () => {
    render(<TrendingToggle type="movie" window="day" />);
    expect(screen.getAllByRole("button", { name: "تمرير علامات التبويب إلى اليمين" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "تمرير علامات التبويب إلى اليسار" })).toHaveLength(2);
  });

  it("names a service tag's remove button", () => {
    const catalogue = [{ id: 8, name: "Netflix", logoPath: null }];
    const { container } = render(
      <ServicesPicker catalogue={catalogue} value={[8]} onChange={() => {}} isDisabled={false} atLimit={false} />,
    );
    expect(container.querySelector('[data-slot="tag-remove-button"]')).toHaveAttribute("aria-label", "إزالة");
  });

  it("names a toast's close button", async () => {
    render(<ToastProvider />);
    act(() => {
      toast.success("تم نسخ الرابط");
    });
    expect(await screen.findByRole("button", { name: "إغلاق" })).toBeInTheDocument();
  });
});
