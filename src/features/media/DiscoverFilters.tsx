"use client";
import React from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { Label, ListBox, Select } from "@heroui/react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import ServicesToggle from "@/features/media/ServicesToggle";
import {
  DEFAULT_DISCOVER_QUERY,
  DISCOVER_LANGUAGES,
  DISCOVER_MIN_RATINGS,
  DISCOVER_SORTS,
  DISCOVER_YEAR_FLOOR,
  TV_STATUS_FILTERS,
  type DiscoverQuery,
  type DiscoverSort,
  type MediaType,
  type TvStatusFilter,
} from "@/lib/types";

/** The "no preference" option id, shared by the year, rating, language and
 * status selects (and /pick's). Never a real filter value. */
export const ANY = "any";

/**
 * Pure href builder: apply `patch` to `query`, reset to page 1 (a filter change
 * invalidates the current page), and hand the result to the right paths
 * builder. Exported so the URL contract is unit-tested without driving a
 * HeroUI popover in jsdom.
 */
export function nextDiscoverHref(
  mediaType: MediaType,
  genreId: number,
  query: DiscoverQuery,
  patch: Partial<DiscoverQuery>,
): string {
  const next: DiscoverQuery = { ...query, ...patch, page: 1 };
  return mediaType === "movie" ? paths.movieGenre(genreId, next) : paths.seriesGenre(genreId, next);
}

/** HeroUI's Select onChange hands back `Key | Key[] | null`. */
function selectedId(value: unknown): string {
  const key = Array.isArray(value) ? value[0] : value;
  return key == null ? ANY : String(key);
}

export function Filter({
  name,
  label,
  value,
  onSelect,
  children,
}: {
  name: string;
  label: string;
  value: string;
  onSelect: (id: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div data-filter={name} className="w-[150px]">
      <Select
        className="w-full"
        value={value}
        onChange={(next) => onSelect(selectedId(next))}
        placeholder={label}
      >
        <Label>{label}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>{children}</ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}

export function Option({ id, children }: { id: string; children: string }) {
  return (
    <ListBox.Item id={id} textValue={children}>
      {children}
      <ListBox.ItemIndicator />
    </ListBox.Item>
  );
}

function DiscoverFilters({
  mediaType,
  genreId,
  query,
}: {
  mediaType: MediaType;
  genreId: number;
  query: DiscoverQuery;
}) {
  const router = useRouter();
  const t = useTranslations("media.client.filters");
  const currentYear = new Date().getFullYear();
  const years = Array.from(
    { length: currentYear - DISCOVER_YEAR_FLOOR + 1 },
    (_, i) => currentYear - i,
  );

  const go = (patch: Partial<DiscoverQuery>) =>
    router.push(nextDiscoverHref(mediaType, genreId, query, patch));

  const sort = query.sort ?? DEFAULT_DISCOVER_QUERY.sort;
  // Ignores `services`: on a shared ?services=mine link a signed-out visitor must not get a Reset for a filter
  // that does nothing for them. Reset (the bare genre path) still clears it.
  const isFiltered =
    sort !== DEFAULT_DISCOVER_QUERY.sort ||
    query.year !== undefined ||
    query.minRating !== undefined ||
    query.language !== undefined ||
    query.status !== undefined;

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Filter
        name="sort"
        label={t("sort")}
        value={sort}
        onSelect={(id) => go({ sort: id as DiscoverSort })}
      >
        {DISCOVER_SORTS.map((option) => (
          <Option key={option} id={option}>
            {t(`sorts.${option}`)}
          </Option>
        ))}
      </Filter>

      <Filter
        name="year"
        label={t("year")}
        value={query.year ? String(query.year) : ANY}
        onSelect={(id) => go({ year: id === ANY ? undefined : Number(id) })}
      >
        <Option id={ANY}>{t("anyYear")}</Option>
        {years.map((year) => (
          <Option key={year} id={String(year)}>
            {String(year)}
          </Option>
        ))}
      </Filter>

      <Filter
        name="rating"
        label={t("rating")}
        value={query.minRating ? String(query.minRating) : ANY}
        onSelect={(id) => go({ minRating: id === ANY ? undefined : Number(id) })}
      >
        <Option id={ANY}>{t("anyRating")}</Option>
        {DISCOVER_MIN_RATINGS.map((rating) => (
          <Option key={rating} id={String(rating)}>
            {t("ratingAtLeast", { rating })}
          </Option>
        ))}
      </Filter>

      <Filter
        name="lang"
        label={t("language")}
        value={query.language ?? ANY}
        onSelect={(id) => go({ language: id === ANY ? undefined : id })}
      >
        <Option id={ANY}>{t("anyLanguage")}</Option>
        {DISCOVER_LANGUAGES.map((language) => (
          <Option key={language.code} id={language.code}>
            {t(`languages.${language.code}`)}
          </Option>
        ))}
      </Filter>

      {mediaType === "tv" && (
        <Filter
          name="status"
          label={t("status")}
          value={query.status ?? ANY}
          onSelect={(id) => go({ status: id === ANY ? undefined : (id as TvStatusFilter) })}
        >
          <Option id={ANY}>{t("anyStatus")}</Option>
          {TV_STATUS_FILTERS.map((status) => (
            <Option key={status} id={status}>
              {t(`statuses.${status}`)}
            </Option>
          ))}
        </Filter>
      )}

      {isFiltered && (
        <Link
          aria-label={t("reset")}
          className="pb-2 text-sm text-white/60 underline-offset-4 transition hover:text-white hover:underline"
          href={mediaType === "movie" ? paths.movieGenre(genreId) : paths.seriesGenre(genreId)}
        >
          {t("reset")}
        </Link>
      )}

      {/* Last, so nothing moves when it appears after hydration. */}
      <ServicesToggle
        on={query.services === "mine"}
        onHref={nextDiscoverHref(mediaType, genreId, query, { services: "mine" })}
        offHref={nextDiscoverHref(mediaType, genreId, query, { services: undefined })}
      />
    </div>
  );
}

export default DiscoverFilters;
