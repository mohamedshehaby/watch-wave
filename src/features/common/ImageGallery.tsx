import React from "react";
import Heading from "@/components/Heading";
import Lightbox from "@/features/common/Lightbox";
import type { ImageInfo } from "@/lib/types";

/**
 * Section shell for a row of images. Server-safe: it owns the heading and the
 * empty guard, and hands the interactive thumbnails + overlay to Lightbox, which
 * is the client half.
 */
function ImageGallery({
  images,
  title,
  heading = "Images",
}: {
  images: ImageInfo[];
  title: string;
  heading?: string;
}) {
  if (images.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{heading}</Heading>
      <Lightbox images={images} title={title} />
    </section>
  );
}

export default ImageGallery;
