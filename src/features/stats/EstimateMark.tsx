"use client";
import React from "react";
import { Tooltip } from "@heroui/react";

/** The "~" in front of an estimated number. Hover or focus shows why; the note is also its accessible name. */
export default function EstimateMark({ note }: { note: string }) {
  return (
    <Tooltip delay={0}>
      <Tooltip.Trigger aria-label={note} className="mr-0.5 cursor-help rounded-sm">
        <span aria-hidden="true">~</span>
      </Tooltip.Trigger>
      {/* HeroUI's tooltip breaks anywhere (break-all); a sentence should wrap between words. */}
      <Tooltip.Content showArrow className="break-normal">
        <Tooltip.Arrow />
        <p>{note}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}
