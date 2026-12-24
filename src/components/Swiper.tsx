"use client";
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Swiper as ReactSwiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperInstance } from "swiper";
import { useLocale, useTranslations } from "next-intl";
import { FaPause, FaPlay } from "react-icons/fa";

import "swiper/css";
import "swiper/css/a11y";

import { A11y, Autoplay, EffectCoverflow } from "swiper/modules";
import type { MediaSummary } from "@/lib/types";
import Billboard from "@/components/Billboard";
import { mediaHref } from "@/features/media/MediaCard";
import { isRtl } from "@/i18n/routing";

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

  // Only the slide on show is a Tab stop (one stop, always in view: the loop moves the other slides'
  // elements around, which drops focus from them). The arrow keys step through the rest, and the
  // focus follows the link. Like the lightbox, the keys follow the direction on screen.
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const followFocus = useRef(false);
  const forward = isRtl(useLocale()) ? "ArrowLeft" : "ArrowRight";
  const back = forward === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";

  useEffect(() => {
    if (!followFocus.current) return;
    followFocus.current = false;
    // Never take the focus from somewhere else on the page. Body counts as ours: the loop can drop
    // the focus there when it moves the slide's element.
    const focused = document.activeElement;
    if (focused && focused !== document.body && !root.current?.contains(focused)) return;
    root.current?.querySelector<HTMLElement>('.swiper-slide a[tabindex="0"]')?.focus({ preventScroll: true });
  }, [active]);

  useEffect(() => {
    if (!swiper || swiper.destroyed) return;
    const run = playing && !held;
    if (run === swiper.autoplay.running) return;
    if (run) swiper.autoplay.start();
    else swiper.autoplay.stop();
  }, [swiper, playing, held]);

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(event) => {
        if (!swiper || (event.key !== forward && event.key !== back)) return;
        event.preventDefault();
        // Swiper refuses a step while one is still running (a second press, a held key) and answers
        // false. Follow only a step that happens, or the flag would wait for autoplay's next one.
        const moved = event.key === forward ? swiper.slideNext() : swiper.slidePrev();
        const onSlide = event.target instanceof Element && event.target.closest(".swiper-slide") !== null;
        followFocus.current = onSlide && moved === true;
      }}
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
        onRealIndexChange={(instance) => setActive(instance.realIndex)}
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
        // Names the carousel and each slide ("3 / 20") for a screen reader.
        a11y={{ containerMessage: t("label") }}
        modules={[A11y, Autoplay, EffectCoverflow]}
        className="mySwiper"
      >
        {medias.map((media, index) => (
          <SwiperSlide key={`${media.mediaType}-${media.id}`}>
            <Billboard media={media} href={mediaHref(media)} priority={index === 0} tabbable={index === active} />
          </SwiperSlide>
        ))}
      </ReactSwiper>
    </div>
  );
}

export default Swiper;
