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
  const { contains } = useFilter({ sensitivity: "base" });
  const t = useTranslations("account.client.whereToWatch.services");
  const tA11y = useTranslations("common.a11y");
  const chosen = catalogue.filter((service) => value.includes(service.id));
  return (
    <div className="flex flex-col gap-3">
      <Autocomplete
        className="w-full max-w-sm"
        placeholder={t("placeholder")}
        selectionMode="multiple"
        isDisabled={isDisabled}
        value={value}
        onChange={(keys) => onChange(((keys as Key[] | null) ?? []).map(Number))}
        disabledKeys={atLimit ? catalogue.filter((s) => !value.includes(s.id)).map((s) => s.id) : undefined}
      >
        <Label>{t("label")}</Label>
        <Autocomplete.Trigger>
          <Autocomplete.Value>
            {({ defaultChildren, isPlaceholder }) =>
              isPlaceholder || value.length === 0
                ? defaultChildren
                : t("count", { count: value.length })
            }
          </Autocomplete.Value>
          <Autocomplete.Indicator />
        </Autocomplete.Trigger>
        {atLimit && <Description>{t("limit")}</Description>}
        <Autocomplete.Popover>
          <Autocomplete.Filter filter={contains}>
            <Search label={t("search")} />
            <ListBox renderEmptyState={() => <EmptyState>{t("empty")}</EmptyState>}>
              {catalogue.map((service) => {
                // No <img> at all without a logo (signed-in/account.mjs fails on img[src=""]).
                const src = logoUrl(service.logoPath, "w92");
                return (
                  <ListBox.Item key={service.id} id={service.id} textValue={service.name}>
                    {src && <Image alt="" className="size-6 rounded-[6px]" height={24} src={src} width={24} />}
                    {service.name}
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
          aria-label={t("chosen")}
          onRemove={(keys) => onChange(value.filter((id) => !keys.has(id)))}
          size="sm"
        >
          <TagGroup.List>
            {chosen.map((service) => (
              <Tag key={service.id} id={service.id} textValue={service.name}>
                {service.name}
                <Tag.RemoveButton aria-label={tA11y("removeTag")} />
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
      )}
    </div>
  );
}
