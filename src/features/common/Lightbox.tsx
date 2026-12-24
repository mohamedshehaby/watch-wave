"use client";
import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Modal } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { isRtl } from "@/i18n/routing";
import { backdropUrl } from "@/lib/tmdb/images";
import type { ImageInfo } from "@/lib/types";

/** Wraps at both ends: stepping left from the first image lands on the last. */
export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (current + delta + length) % length;
}

const ARROW_BUTTON_CLASSES =
  "flex h-10 w-10 items-center justify-center rounded-full bg-surface-secondary text-lg text-ink/80 transition-colors hover:bg-default hover:text-ink";

function Lightbox({ images, title }: { images: ImageInfo[]; title: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const t = useTranslations("details.client.lightbox");
  const tA11y = useTranslations("common.a11y");
  // The thumbnails run right to left in Arabic, so the arrow keys follow the direction on screen.
  const forward = isRtl(useLocale()) ? "ArrowLeft" : "ArrowRight";
  const back = forward === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";

  const step = useCallback(
    (delta: number) => setIndex((current) => stepIndex(current, delta, images.length)),
    [images.length],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === back) {
        event.preventDefault();
        step(-1);
      } else if (event.key === forward) {
        event.preventDefault();
        step(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, step, forward, back]);

  // After the hooks, so the hook order stays stable for every render.
  if (images.length === 0) return null;

  const current = images[index];
  const fullSrc = backdropUrl(current.path, "original");

  return (
    <>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 scrollbar-none">
        {images.map((image, position) => {
          const thumbSrc = backdropUrl(image.path, "w500");
          if (!thumbSrc) return null;
          return (
            <li key={image.path} className="shrink-0">
              <button
                type="button"
                aria-label={t("open", { position: position + 1, total: images.length })}
                onClick={() => {
                  setIndex(position);
                  setIsOpen(true);
                }}
                className="relative block h-24 w-44 cursor-pointer overflow-hidden rounded-[10px] bg-surface-secondary brightness-75 transition hover:brightness-100 md:h-28 md:w-52"
              >
                <Image
                  fill
                  sizes="208px"
                  alt={t("thumbnailAlt", { title, position: position + 1 })}
                  className="object-cover"
                  src={thumbSrc}
                />
              </button>
            </li>
          );
        })}
      </ul>

      <Modal.Backdrop
        variant="blur"
        isDismissable
        isKeyboardDismissDisabled={false}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
      >
        <Modal.Container placement="center" size="cover">
          <Modal.Dialog
            aria-label={t("dialog", { title })}
            className="relative z-50 mx-1 my-1 flex h-full max-h-[90dvh] w-full max-w-[92dvw] flex-col gap-0 overflow-hidden rounded-[14px] bg-surface p-0 shadow-nextui-sm sm:mx-6 sm:my-10"
          >
            <Modal.Header className="flex flex-initial flex-row items-center gap-3 px-6 py-4">
              {/* v2's ModalContent shipped a close button by default: 32x32 at
                  top-1/right-1, 16px icon, foreground-500 — matched here and in VideoItem. */}
              <Modal.CloseTrigger aria-label={tA11y("close")} className="absolute end-1 top-1 size-8 rounded-full bg-transparent p-2 text-muted transition-colors hover:bg-surface-secondary active:bg-default">
                <svg
                  aria-hidden="true"
                  className="mx-0 my-0 size-4"
                  fill="none"
                  focusable="false"
                  height="1em"
                  role="presentation"
                  viewBox="0 0 24 24"
                  width="1em"
                >
                  <path
                    d="M18 6L6 18M6 6l12 12"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                  />
                </svg>
              </Modal.CloseTrigger>
              <span aria-hidden dir="ltr" className="text-sm text-ink/60">{`${index + 1} / ${images.length}`}</span>
              {/* What a screen reader hears when the picture changes: focus stays on the arrow button. */}
              <span aria-live="polite" aria-atomic="true" className="sr-only">
                {t("position", { position: index + 1, total: images.length })}
              </span>
            </Modal.Header>

            <Modal.Body className="flex h-full w-full flex-1 flex-col gap-3 px-6 py-2">
              <div className="relative h-full w-full">
                {fullSrc && (
                  <Image
                    fill
                    sizes="92vw"
                    alt={t("imageAlt", { title, position: index + 1 })}
                    className="object-contain"
                    src={fullSrc}
                  />
                )}
              </div>
            </Modal.Body>

            <Modal.Footer className="flex flex-initial items-center justify-center gap-4 px-6 py-4">
              <button
                type="button"
                aria-label={t("previous")}
                onClick={() => step(-1)}
                className={ARROW_BUTTON_CLASSES}
              >
                <span aria-hidden className="inline-block rtl:-scale-x-100">&larr;</span>
              </button>
              <button
                type="button"
                aria-label={t("next")}
                onClick={() => step(1)}
                className={ARROW_BUTTON_CLASSES}
              >
                <span aria-hidden className="inline-block rtl:-scale-x-100">&rarr;</span>
              </button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

export default Lightbox;
