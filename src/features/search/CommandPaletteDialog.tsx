"use client";
import React from "react";
import { Modal } from "@heroui/react";
import CommandPaletteSearch from "@/features/search/CommandPaletteSearch";
import { useTranslations } from "next-intl";

interface CommandPaletteDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * The palette's overlay. Kept as a separate file with no logic of its own for
 * the same reason AuthModal is: React Aria overlays are not exercised in
 * jsdom in this repo, so consumers mock this component out and the behavior
 * lives in CommandPaletteSearch (unit-tested) and the Playwright checks.
 */
function CommandPaletteDialog({ isOpen, onOpenChange }: CommandPaletteDialogProps) {
  const t = useTranslations("common.search");
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} variant="blur">
      <Modal.Container placement="top" size="lg">
        <Modal.Dialog aria-label={t("inputLabel")} className="p-3">
          <CommandPaletteSearch onClose={() => onOpenChange(false)} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export default CommandPaletteDialog;
