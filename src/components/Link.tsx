"use client";
import React from "react";
import { Link as HeroUiLink } from "@heroui/react";
import { cn } from "@/lib/utils";

type Underline = "none" | "hover" | "always" | "active" | "focus" | undefined;

/**
 * HeroUI v3's Link dropped the `underline` prop (it underlines on hover by
 * default), so the wrapper maps the old values onto text-decoration classes.
 */
const UNDERLINE_CLASSES: Record<NonNullable<Underline>, string> = {
  none: "no-underline hover:no-underline",
  hover: "no-underline hover:underline",
  always: "underline",
  active: "no-underline active:underline",
  focus: "no-underline focus:underline",
};

function Link({
  children,
  underline = "none",
  href,
}: {
  children: React.ReactNode;
  underline: Underline;
  href: string;
}) {
  return (
    <HeroUiLink
      href={href}
      className={cn(
        "text-base font-normal text-accent underline-offset-4 transition-opacity hover:opacity-80 hover:decoration-current",
        UNDERLINE_CLASSES[underline],
      )}
    >
      {children}
    </HeroUiLink>
  );
}

export default Link;
