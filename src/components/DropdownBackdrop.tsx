"use client";
import { createPortal } from "react-dom";

/**
 * v2's `<Dropdown backdrop="blur">` painted a blurred full-viewport overlay
 * while the menu was open. v3 has no such prop, so it is rendered here with
 * the v2 theme's values (`bg-overlay/30 backdrop-blur-md backdrop-saturate-150`,
 * where the dark `overlay` token was black).
 *
 * It is portalled to `<body>` for two reasons: the navbar sets its own
 * `backdrop-filter`, which would otherwise make it the backdrop root and
 * neutralise the blur, and React Aria mounts popovers at z-index 100000, so the
 * backdrop has to sit just below that.
 *
 * `isOpen` only ever becomes true from a user interaction, so the server and
 * the first client render always agree on rendering nothing.
 */
function DropdownBackdrop({ isOpen }: { isOpen: boolean }) {
  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[99999] bg-black/30 backdrop-blur-md backdrop-saturate-150"
    />,
    document.body,
  );
}

export default DropdownBackdrop;
