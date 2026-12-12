"use client";
import React from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { Switch } from "@heroui/react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { prefsOf, withServices } from "@/lib/whereToWatch";

/**
 * "On my services", URL-driven like DiscoverFilters: genre pages and the Watchlist tab pass their own on/off
 * hrefs. Without `hasServices` it asks useCurrentUser(), and renders nothing at all (no wrapper) before
 * hydration, while loading and signed out, so signed-out pages never change. The Watchlist passes the
 * server-known `hasServices` and renders at once.
 */
function ServicesToggle({
  on,
  onHref,
  offHref,
  hasServices,
}: {
  on: boolean;
  onHref: string;
  offHref: string;
  hasServices?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("media.client.services");
  const { user, isLoading } = useCurrentUser();
  if (hasServices === undefined && (isLoading || !user)) return null;
  const withMine = hasServices ?? withServices(prefsOf(user)) !== null;

  return (
    <div data-filter="services" className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2">
      {withMine ? (
        <>
          <Switch isSelected={on} onChange={(next) => router.push(next ? onHref : offHref)}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              {t("onMine")}
            </Switch.Content>
          </Switch>
          <span className="text-xs text-white/60">{t("credit")}</span>
        </>
      ) : (
        <Link
          className="text-sm text-white underline underline-offset-4"
          href={paths.profiles("where-to-watch")}
        >
          {t("choose")}
        </Link>
      )}
    </div>
  );
}

export default ServicesToggle;
