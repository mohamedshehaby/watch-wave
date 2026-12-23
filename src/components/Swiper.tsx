"use client";
import React from "react";

import { Swiper as ReactSwiper, SwiperSlide } from "swiper/react";
import { useTranslations } from "next-intl";

import "swiper/css";
import "swiper/css/a11y";

import { A11y, Autoplay, EffectCoverflow } from "swiper/modules";
import type { MediaSummary } from "@/lib/types";
import Billboard from "@/components/Billboard";
import { mediaHref } from "@/features/media/MediaCard";

function Swiper({ medias }: { medias: MediaSummary[] }) {
  const t = useTranslations("common.carousel");

  return (
    <ReactSwiper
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
      }}
      // Names the carousel and each slide ("3 / 20"), and brings a slide into view when the keyboard
      // reaches its link: without it the browser scrolls the clipped container and the row breaks.
      a11y={{ containerMessage: t("label") }}
      modules={[A11y, Autoplay, EffectCoverflow]}
      className="mySwiper"
    >
      {medias.map((media) => (
        <SwiperSlide key={`${media.mediaType}-${media.id}`}>
          <Billboard media={media} href={mediaHref(media)} />
        </SwiperSlide>
      ))}
    </ReactSwiper>
  );
}

export default Swiper;
