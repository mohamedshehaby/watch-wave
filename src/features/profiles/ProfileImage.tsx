"use client";
import React from "react";
import NextImage from "next/image";

const PROFILE_IMAGE_SRC = "/images/profile-blue-image.png";

/**
 * HeroUI v3 removed `Image`, so v2's `isBlurred` is rebuilt as a sharp layer
 * over a blurred, scaled-up copy of the same image.
 */
function ProfileImage() {
  return (
    <div className="relative rounded-[14px]" style={{ maxWidth: 176 }}>
      <NextImage
        className="relative z-10 rounded-[14px]"
        width={176}
        height={176}
        src={PROFILE_IMAGE_SRC}
        alt={`Profile image of `}
      />
      <NextImage
        aria-hidden="true"
        className="absolute inset-0 z-0 h-full w-full translate-y-1 scale-105 rounded-[14px] object-cover opacity-30 blur-lg saturate-150"
        width={176}
        height={176}
        src={PROFILE_IMAGE_SRC}
        alt={`Profile image of `}
      />
    </div>
  );
}

export default ProfileImage;
