"use client";
import React from "react";
import Image from "next/image";
import { FaYoutube } from "react-icons/fa";
import { Modal, useOverlayState } from "@heroui/react";
import { useTranslations } from "next-intl";

function VideoItem({ video }: { video: { key: string; name: string } }) {
  const { isOpen, open, setOpen } = useOverlayState();
  const t = useTranslations("common.a11y");
  const tVideo = useTranslations("details.client.video");

  return (
    <>
    <div
      className="relative brightness-75 group hover:brightness-100 focus-within:brightness-100 cursor-pointer transition w-full  aspect-video shrink-0 bg-black/50 rounded-md overflow-hidden"
    >
      <div className="w-full h-full">
        <Image
          fill
          className="object-cover"
          src={`https://img.youtube.com/vi/${video.key}/hqdefault.jpg`}
          alt=""
        />
      </div>

      <div className="absolute  inset-0 flex items-center justify-center">
        <FaYoutube className="group-hover:text-red-700  text-white" size="40" />
      </div>

      {/* The opener is a real button over the tile, and the name is on it, so the thumbnail's alt is empty. */}
      <button
        type="button"
        aria-label={tVideo("play", { name: video.name })}
        onClick={open}
        className="absolute inset-0 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-white"
      />
    </div>

      {/* A sibling, not a child of the tile: a click inside the dialog must not reach the opener. */}
      <Modal.Backdrop
        variant="blur"
        isDismissable
        isKeyboardDismissDisabled={false}
        isOpen={isOpen}
        onOpenChange={setOpen}
      >
        <Modal.Container placement="center" className="w-screen">
          <Modal.Dialog
            aria-label={video.name}
            className="relative z-50 mx-1 my-1 flex h-full max-h-[80dvh] w-full max-w-[80dvw] flex-col gap-0 overflow-y-hidden rounded-[14px] bg-surface p-0 shadow-nextui-sm sm:mx-6 sm:my-16"
          >
            <Modal.Header className="flex flex-initial flex-col gap-1 px-6 py-4">
              {/* v2's ModalContent shipped a close button by default: 32x32 at
                  top-1/right-1, 16px icon, foreground-500. */}
              <Modal.CloseTrigger aria-label={t("close")} className="absolute end-1 top-1 size-8 rounded-full bg-transparent p-2 text-muted transition-colors hover:bg-surface-secondary active:bg-default">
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
              <h2 dir="auto" className="text-xl font-semibold">{video.name}</h2>
            </Modal.Header>
            <Modal.Body className="flex h-full w-full flex-1 flex-col gap-3 px-6 py-2 lg:py-6">
              <iframe
                title={video.name}
                src={`https://www.youtube.com/embed/${video.key}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full"
              />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

export default VideoItem;
