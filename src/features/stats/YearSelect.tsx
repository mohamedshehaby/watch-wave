"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Label, ListBox, Select } from "@heroui/react";
import { nextHistoryHref, nextStatsHref } from "@/lib/stats";

/** URL-driven like DiscoverFilters: holds no state; a choice pushes the period's href. */
export default function YearSelect({
  value,
  years,
  currentYear,
  route = "stats",
}: {
  value: string;
  years: number[];
  currentYear: number;
  route?: "stats" | "history";
}) {
  const router = useRouter();
  const t = useTranslations("stats.client.year");
  const options = [{ id: "all", label: t("allTime") }, ...years.map((y) => ({ id: String(y), label: String(y) }))];

  return (
    <div data-filter="year" className="w-[150px]">
      <Select
        className="w-full"
        value={value}
        placeholder={t("label")}
        onChange={(next) => {
          // HeroUI's Select onChange hands back `Key | Key[] | null`.
          const key = Array.isArray(next) ? next[0] : next;
          if (key == null || String(key) === value) return;
          router.push(route === "history" ? nextHistoryHref(String(key)) : nextStatsHref(String(key), currentYear));
        }}
      >
        <Label>{t("label")}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            {options.map((o) => (
              <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
                {o.label}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}
