"use client";
import React from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { useTranslations } from "next-intl";
import DropdownBackdrop from "@/components/DropdownBackdrop";
import { cn } from "@/lib/utils";
import {
  parseTheme,
  readThemeChoice,
  setThemeChoice,
  subscribeToTheme,
  THEME_CHOICES,
  type ThemeChoice,
} from "@/lib/theme";

const serverChoice = (): ThemeChoice => "dark";

/**
 * Both glyphs are in the markup and CSS shows the one for the theme on `<html>`: the moon by default, the sun
 * under `.light`. So the server's button is already right before hydration, whatever the visitor chose (the
 * inline script in the root layout has set the class by then), and nothing shifts or flashes.
 */
function ThemeGlyph() {
  const shared = {
    "aria-hidden": true,
    fill: "none",
    focusable: false,
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    strokeWidth: 1.5,
    viewBox: "0 0 24 24",
  } as const;

  return (
    <>
      <svg {...shared} className="size-5 in-[.light]:hidden" data-theme-glyph="dark">
        <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
      </svg>
      <svg {...shared} className="hidden size-5 in-[.light]:block" data-theme-glyph="light">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </svg>
    </>
  );
}

/**
 * Dark, Light or System. The choice is the visitor's browser's (localStorage, src/lib/theme.ts), never the
 * account's. `showLabel` is the mobile menu's row: the same control with its name written out.
 */
function ThemeSwitcher({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const t = useTranslations("common.theme");
  const [isOpen, setIsOpen] = React.useState(false);
  // The server and the hydrating render say "dark"; the stored choice arrives right after, and only the menu's
  // checkmark (closed until a click) depends on it.
  const choice = React.useSyncExternalStore(subscribeToTheme, readThemeChoice, serverChoice);
  const choiceId = React.useId();

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button
        aria-describedby={choiceId}
        aria-label={t("label")}
        className={cn(
          "h-8 min-w-8 shrink-0 gap-2 rounded-[8px] bg-transparent px-0 text-sm font-normal text-ink/80 hover:bg-transparent hover:opacity-80 md:h-8",
          !showLabel && "w-8",
          className,
        )}
        data-theme-switcher
        isIconOnly={!showLabel}
        variant="ghost"
      >
        <ThemeGlyph />
        {showLabel && <span aria-hidden="true">{t("label")}</span>}
        {/* The name stays "Theme"; the current choice is the button's description, heard without opening the menu. */}
        <span className="sr-only" id={choiceId}>
          {t(choice)}
        </span>
      </Button>

      <DropdownBackdrop isOpen={isOpen} />

      <Dropdown.Popover className="min-w-[200px] rounded-[14px] bg-surface p-1 shadow-nextui-md" placement="bottom end">
        <Dropdown.Menu
          aria-label={t("label")}
          className="gap-0.5 p-1"
          onAction={(key) => setThemeChoice(parseTheme(key))}
          selectedKeys={[choice]}
          selectionMode="single"
        >
          {THEME_CHOICES.map((option) => (
            <Dropdown.Item
              className="gap-2 rounded-[8px] py-1.5 pe-2 text-foreground"
              id={option}
              key={option}
              textValue={t(option)}
            >
              <Dropdown.ItemIndicator className="text-foreground" />
              <Label>{t(option)}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export default ThemeSwitcher;
