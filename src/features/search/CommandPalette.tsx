"use client";
import React, { useEffect, useState } from "react";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { SEARCH_SHELL_CLASSES } from "@/features/search/SearchBox";
import CommandPaletteDialog from "@/features/search/CommandPaletteDialog";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

/**
 * The palette's entry point: the navbar's desktop search field. Clicking it
 * opens the full search overlay rather than typing inline, so one field
 * serves both the quick results and the full `/search` page (the overlay's
 * last row goes there). Ctrl/Cmd+K opens the same overlay from anywhere.
 *
 * The trigger deliberately wears `SEARCH_SHELL_CLASSES` — the same shell the
 * real `SearchBox` uses, which still renders inside the mobile menu — so the
 * navbar looks unchanged while the interaction moves into the overlay.
 */
function CommandPalette({ className }: { className?: string }) {
  const t = useTranslations("common.search");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      // Match the physical key so non-Latin layouts (where `key` is e.g. "л")
      // still work; fall back to `key` only when the browser reports no code.
      const isK = event.code ? event.code === "KeyK" : event.key.toLowerCase() === "k";
      if (!isK) return;
      // Firefox focuses its own search bar on Ctrl+K; Chrome's omnibox has its
      // own binding. Claim the combination for the app.
      event.preventDefault();
      // Holding the keys fires auto-repeat keydowns; toggling on each would
      // flicker the dialog open and shut.
      if (event.repeat) return;
      setIsOpen((open) => !open);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label={t("openPalette")}
        aria-keyshortcuts="Meta+K Control+K"
        onClick={() => setIsOpen(true)}
        className={cn(SEARCH_SHELL_CLASSES, "w-full max-w-[15rem] cursor-text text-start", className)}
      >
        {/* Mirrors the real input's placeholder line so the shell reads as a
            field, not a button, at a glance. */}
        <span className="w-full min-w-0 truncate text-sm text-white/40">{t("placeholder")}</span>
        <FaMagnifyingGlass aria-hidden className="shrink-0 text-white/60" size="14" />
      </button>

      <CommandPaletteDialog isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}

export default CommandPalette;
