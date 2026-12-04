"use client";
import React from "react";
import { FaShareNodes } from "react-icons/fa6";
import { toast } from "@heroui/react";
import { cn } from "@/lib/utils";

/**
 * Shares `url`. Uses the Web Share API where it exists (every mobile browser,
 * Safari on macOS) and falls back to copying the URL to the clipboard
 * everywhere else, confirming with a toast. Never throws.
 */
export async function shareLink(title: string, url: string) {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return;
    } catch (e: unknown) {
      // AbortError is the visitor closing the share sheet. That is a
      // decision, not a failure — do not quietly copy instead.
      // InvalidStateError is a second click while the sheet from the first
      // is still open; copying behind it would be an unrequested action.
      if (
        e instanceof DOMException &&
        (e.name === "AbortError" || e.name === "InvalidStateError")
      ) {
        return;
      }
      // Anything else (no user gesture, no permission) falls through to the
      // clipboard path below.
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
  } catch (e: unknown) {
    console.warn("could not copy the share link", e);
    toast.danger("Could not copy the link");
  }
}

/**
 * Shares the current page.
 *
 * The URL is read from window.location at click time rather than taken as a
 * prop: the component is mounted inside a Server Component that has no notion
 * of the deployment's public origin, and NEXT_PUBLIC_SITE_URL is only
 * guaranteed to be set in production.
 */
function ShareButton({ title }: { title: string }) {
  return (
    <button
      type="button"
      aria-label="Share"
      onClick={() => shareLink(title, window.location.href)}
      className={cn(
        "flex items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70",
        "size-11 text-xl",
      )}
    >
      <FaShareNodes />
    </button>
  );
}

export default ShareButton;
