"use client";
import React, { useEffect, useState } from "react";
import { Kbd } from "@heroui/react";
import CommandPaletteDialog from "@/features/search/CommandPaletteDialog";

/**
 * The Ctrl/Cmd+K entry point. Owns nothing but the open flag, the global
 * shortcut and the ⌘K hint button that sits beside the navbar search box;
 * everything the palette actually does lives in CommandPaletteSearch.
 */
function CommandPalette() {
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
        aria-label="Open search palette"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={() => setIsOpen(true)}
        className="hidden h-10 items-center rounded-[8px] border border-white/15 px-2 text-white/60 transition-colors hover:border-white/30 hover:text-white/90 lg:flex"
      >
        <Kbd variant="light">
          <Kbd.Abbr keyValue="command" />
          <Kbd.Content>K</Kbd.Content>
        </Kbd>
      </button>

      <CommandPaletteDialog isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}

export default CommandPalette;
