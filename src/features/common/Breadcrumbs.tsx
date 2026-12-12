"use client";
import React from "react";
import { Breadcrumbs as HeroBreadcrumbs } from "@heroui/react";
import { useTranslations } from "next-intl";

export interface Crumb {
  label: string;
  href?: string;
}

function Breadcrumbs({ items }: { items: Crumb[] }) {
  const t = useTranslations("details.client.breadcrumbs");
  if (items.length === 0) return null;

  return (
    <nav aria-label={t("label")}>
      <HeroBreadcrumbs className="text-sm text-white/60">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <HeroBreadcrumbs.Item
              key={`${item.label}-${item.href ?? "current"}`}
              href={item.href}
            >
              {isLast ? (
                () => (
                  <span aria-current="page" className="text-white/90">
                    {item.label}
                  </span>
                )
              ) : (
                item.label
              )}
            </HeroBreadcrumbs.Item>
          );
        })}
      </HeroBreadcrumbs>
    </nav>
  );
}

export default Breadcrumbs;
