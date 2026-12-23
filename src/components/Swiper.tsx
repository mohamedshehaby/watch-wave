"use client";
import React, { useEffect, useState, useSyncExternalStore } from "react";

import { Swiper as ReactSwiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperInstance } from "swiper";
import { useTranslations } from "next-intl";
import { FaPause, FaPlay } from "react-icons/fa";

import "swiper/css";
import "swiper/css/a11y";

import { A11y, Autoplay, EffectCoverflow } from "swiper/modules";
import type { MediaSummary } from "@/lib/types";
import Billboard from "@/components/Billboard";
import { mediaHref } from "@/features/media/MediaCard";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function Swiper({ medias }: { medias: MediaSummary[] }) {
  const t = useTranslations("common.carousel");
  const [swiper, setSwiper] = useState<SwiperInstance | null>(null);
  // The server cannot know, so it renders "playing"; a visitor who asked for less motion gets a
  // stopped carousel right after hydration, 2.5 s before the first slide would have moved.
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
  // null until the button is pressed; the button always wins over the system setting.
  const [choice, setChoice] = useState<boolean | null>(null);
  const playing = choice ?? !reducedMotion;
  // Keyboard focus on a slide's link holds the carousel, or the slide would leave under the focus.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!swiper || swiper.destroyed) return;
    const run = playing && !held;
    if (run === swiper.autoplay.running) return;
    if (run) swiper.autoplay.start();
    else swiper.autoplay.stop();
  }, [swiper, playing, held]);

  return (
    <div
      className="relative"
      onFocus={(event) => setHeld(event.target instanceof Element && event.target.closest(".swiper-slide") !== null)}
      onBlur={() => setHeld(false)}
    >
      {/* Before the slides in the markup, so the keyboard reaches it first. Over the pictures: the
          colours are fixed and the same in both themes. */}
      <button
        type="button"
        aria-label={playing ? t("pause") : t("play")}
        onClick={() => setChoice(!playing)}
        className="absolute end-4 top-20 z-10 flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/40 transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:top-24"
      >
        {playing ? <FaPause aria-hidden size={14} /> : <FaPlay aria-hidden size={14} className="ms-0.5" />}
      </button>
      <ReactSwiper
        onSwiper={setSwiper}
        wrapperClass={" mt-2 lg:mt-8 "}
        effect={"coverflow"}
        grabCursor={true}
        loop
        centeredSlides={true}
        slidesPerView={"auto"}
        coverflowEffect={{
          rotate: 50,
          stretch: 0,
          depth: 100,
          modifier: 1,
          slideShadows: true,
        }}
        autoplay={{
          delay: 2500,
          disableOnInteraction: false,
          pauseOnMouseEnter: true,
        }}
        // Names the carousel and each slide ("3 / 20"), and brings a slide into view when the keyboard
        // reaches its link: without it the browser scrolls the clipped container and the row breaks.
        a11y={{ containerMessage: t("label") }}
        modules={[A11y, Autoplay, EffectCoverflow]}
        className="mySwiper"
      >
        {medias.map((media, index) => (
          <SwiperSlide key={`${media.mediaType}-${media.id}`}>
            <Billboard media={media} href={mediaHref(media)} priority={index === 0} />
          </SwiperSlide>
        ))}
      </ReactSwiper>
    </div>
  );
}

export default Swiper;
