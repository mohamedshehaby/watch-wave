"use client";
import React from "react";
import Image from "next/image";
import {
  Autocomplete,
  Description,
  EmptyState,
  Label,
  ListBox,
  SearchField,
  Tag,
  TagGroup,
  useFilter,
  type Key,
} from "@heroui/react";
import { useTranslations } from "next-intl";
import { logoUrl } from "@/lib/tmdb/images";
import type { ServiceOption } from "@/lib/whereToWatch";

function Search({ label }: { label: string }) {
  const t = useTranslations("common.a11y");
  return (
    <SearchField autoFocus aria-label={label} variant="secondary">
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input placeholder={label} />
        <SearchField.ClearButton aria-label={t("close")} />
      </SearchField.Group>
    </SearchField>
  );
}

export function CountryPicker({
  regions,
  value,
  onChange,
  description,
}: {
  regions: { code: string; name: string }[];
  value: string | null;
  onChange: (code: string | null) => void;
  description?: string;
}) {
  const { contains } = useFilter({ sensitivity: "base" });
  const t = useTranslations("account.client.whereToWatch.country");
  return (
    <Autocomplete
      className="w-full max-w-sm"
      placeholder={t("placeholder")}
      selectionMode="single"
      value={value}
      onChange={(key) => onChange(key == null ? null : String(key))}
    >
      <Label>{t("label")}</Label>
      <Autocomplete.Trigger>
        <Autocomplete.Value />
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      {description && <Description>{description}</Description>}
      <Autocomplete.Popover>
        <Autocomplete.Filter filter={contains}>
          <Search label={t("search")} />
          <ListBox renderEmptyState={() => <EmptyState>{t("empty")}</EmptyState>}>
            {regions.map((region) => (
              <ListBox.Item key={region.code} id={region.code} textValue={region.name}>
                {region.name}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}

type PickerLabels = {
  label: string;
  placeholder: string;
  search: string;
  empty: string;
  /** The tag group's accessible name. */
  chosen: string;
  /** Shown under the trigger at the limit. */
  limit: string;
  count: (count: number) => string;
};

/** A searchable multi-select in the given order, with the chosen options as removable tags below. */
function MultiPicker({
  options,
  value,
  onChange,
  isDisabled,
  atLimit,
  labels,
}: {
  options: ServiceOption[];
  value: number[];
  onChange: (ids: number[]) => void;
  isDisabled?: boolean;
  atLimit: boolean;
  labels: PickerLabels;
}) {
  const { contains } = useFilter({ sensitivity: "base" });
  const tA11y = useTranslations("common.a11y");
  const chosen = options.filter((option) => value.includes(option.id));
  return (
    <div className="flex flex-col gap-3">
      <Autocomplete
        className="w-full max-w-sm"
        placeholder={labels.placeholder}
        selectionMode="multiple"
        isDisabled={isDisabled}
        value={value}
        onChange={(keys) => onChange(((keys as Key[] | null) ?? []).map(Number))}
        disabledKeys={atLimit ? options.filter((o) => !value.includes(o.id)).map((o) => o.id) : undefined}
      >
        <Label>{labels.label}</Label>
        <Autocomplete.Trigger>
          <Autocomplete.Value>
            {({ defaultChildren, isPlaceholder }) =>
              isPlaceholder || value.length === 0 ? defaultChildren : labels.count(value.length)
            }
          </Autocomplete.Value>
          <Autocomplete.Indicator />
        </Autocomplete.Trigger>
        {atLimit && <Description>{labels.limit}</Description>}
        <Autocomplete.Popover>
          <Autocomplete.Filter filter={contains}>
            <Search label={labels.search} />
            <ListBox renderEmptyState={() => <EmptyState>{labels.empty}</EmptyState>}>
              {options.map((option) => {
                // No <img> at all without a logo (signed-in/account.mjs fails on img[src=""]).
                const src = logoUrl(option.logoPath, "w92");
                return (
                  <ListBox.Item key={option.id} id={option.id} textValue={option.name}>
                    {src && <Image alt="" className="size-6 rounded-[6px]" height={24} src={src} width={24} />}
                    {option.name}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                );
              })}
            </ListBox>
          </Autocomplete.Filter>
        </Autocomplete.Popover>
      </Autocomplete>
      {chosen.length > 0 && (
        <TagGroup
          aria-label={labels.chosen}
          onRemove={(keys) => onChange(value.filter((id) => !keys.has(id)))}
          size="sm"
        >
          <TagGroup.List>
            {chosen.map((option) => (
              <Tag key={option.id} id={option.id} textValue={option.name}>
                {option.name}
                <Tag.RemoveButton aria-label={tA11y("removeTag")} />
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
      )}
    </div>
  );
}

/** The country's services in TMDB's order, and the chosen ones as removable tags below. */
export function ServicesPicker({
  catalogue,
  value,
  onChange,
  isDisabled,
  atLimit,
}: {
  catalogue: ServiceOption[];
  value: number[];
  onChange: (ids: number[]) => void;
  isDisabled: boolean;
  atLimit: boolean;
}) {
  const t = useTranslations("account.client.whereToWatch.services");
  return (
    <MultiPicker
      options={catalogue}
      value={value}
      onChange={onChange}
      isDisabled={isDisabled}
      atLimit={atLimit}
      labels={{
        label: t("label"),
        placeholder: t("placeholder"),
        search: t("search"),
        empty: t("empty"),
        chosen: t("chosen"),
        limit: t("limit"),
        count: (count) => t("count", { count }),
      }}
    />
  );
}

/** Favourite genres of one media type (the preferences form), from TMDB's catalogue in the page's language. */
export function GenresPicker({
  type,
  genres,
  value,
  onChange,
  atLimit,
}: {
  type: "movie" | "tv";
  genres: { id: number; name: string }[];
  value: number[];
  onChange: (ids: number[]) => void;
  atLimit: boolean;
}) {
  const t = useTranslations("account.client.preferences.genres");
  return (
    <MultiPicker
      options={genres.map((genre) => ({ ...genre, logoPath: null }))}
      value={value}
      onChange={onChange}
      atLimit={atLimit}
      labels={{
        label: t(type === "movie" ? "movieLabel" : "tvLabel"),
        placeholder: t("placeholder"),
        search: t("search"),
        empty: t("empty"),
        chosen: t(type === "movie" ? "movieChosen" : "tvChosen"),
        limit: t("limit"),
        count: (count) => t("count", { count }),
      }}
    />
  );
}
