"use client";
import { useLocale, useTranslations } from "next-intl";
import React from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { ANY, Filter, Option } from "@/features/media/DiscoverFilters";
import ServicesToggle from "@/features/media/ServicesToggle";
import { PICK_TIMES, type PickQuery, type PickTime } from "@/lib/pick";
import { formatRuntime } from "@/lib/utils";

/** URL-driven, like DiscoverFilters: holds no state and pushes hrefs built by paths.pick. */
function PickFilters({ query, genres, hasServices }: { query: PickQuery; genres: string[]; hasServices: boolean }) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("pick.client.filters");
  const go = (patch: PickQuery) => router.push(paths.pick({ ...query, ...patch }));

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Filter
        name="type"
        label={t("type")}
        value={query.type ?? ANY}
        onSelect={(id) => go({ type: id === ANY ? undefined : (id as PickQuery["type"]) })}
      >
        <Option id={ANY}>{t("anyType")}</Option>
        <Option id="movie">{t("movies")}</Option>
        <Option id="tv">{t("series")}</Option>
      </Filter>

      <Filter
        name="time"
        label={t("time")}
        value={query.time ? String(query.time) : ANY}
        onSelect={(id) => go({ time: id === ANY ? undefined : (Number(id) as PickTime) })}
      >
        <Option id={ANY}>{t("anyLength")}</Option>
        {PICK_TIMES.map((minutes) => (
          <Option key={minutes} id={String(minutes)}>
            {t("upTo", { runtime: formatRuntime(minutes, locale) ?? "" })}
          </Option>
        ))}
      </Filter>

      <Filter
        name="genre"
        label={t("genre")}
        value={query.genre ?? ANY}
        onSelect={(id) => go({ genre: id === ANY ? undefined : id })}
      >
        <Option id={ANY}>{t("anyGenre")}</Option>
        {genres.map((genre) => (
          <Option key={genre} id={genre}>
            {genre}
          </Option>
        ))}
      </Filter>

      <ServicesToggle
        on={query.services === "mine"}
        onHref={paths.pick({ ...query, services: "mine" })}
        offHref={paths.pick({ ...query, services: undefined })}
        hasServices={hasServices}
      />

      {paths.pick(query) !== paths.pick() && (
        <Link
          className="pb-2 text-sm text-white/60 underline-offset-4 transition hover:text-white hover:underline"
          href={paths.pick()}
        >
          {t("reset")}
        </Link>
      )}
    </div>
  );
}

export default PickFilters;
