import React from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import { logoUrl } from "@/lib/tmdb/images";
import type { WatchProvider, WatchProviders as WatchProvidersData } from "@/lib/types";

function ProviderLogos({ providers }: { providers: WatchProvider[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {providers.map((provider) => {
        const src = logoUrl(provider.logoPath, "w92");
        return (
          <li
            key={provider.id}
            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-surface-secondary"
          >
            {src && (
              <Image
                width={48}
                height={48}
                alt={provider.name}
                title={provider.name}
                className="h-full w-full object-cover"
                src={src}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ProviderRow({
  label, providers, link,
}: {
  label: string;
  providers: WatchProvider[];
  link: string | null;
}) {
  if (providers.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <span className="w-16 shrink-0 text-sm text-ink/60">{label}</span>
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer">
          <ProviderLogos providers={providers} />
        </a>
      ) : (
        <ProviderLogos providers={providers} />
      )}
    </div>
  );
}

/** Signed in only: the country the section reads and the user's own services among its offers. */
export interface PersonalProviders {
  /** The country's name in the page's language, from the server (`regionName`). */
  country: string;
  /** False when the user saved no country and the section falls back to the United States. */
  saved: boolean;
  /** Their services that carry the title (subscription, free or ads); null when they have no services. */
  yours: WatchProvider[] | null;
}

function WatchProviders({ providers, personal }: { providers: WatchProvidersData; personal?: PersonalProviders }) {
  const t = useTranslations("details.client.whereToWatch");
  const { link, flatrate, rent, buy } = providers;
  const hasPublic = flatrate.length > 0 || rent.length > 0 || buy.length > 0;
  const yours = personal?.yours ?? null;
  const hasYours = yours !== null && yours.length > 0;
  // Signed out, and signed in on the US fallback, an empty country stays invisible as it always was; a saved
  // country says so instead, so the user can see it was applied.
  if (!hasPublic && !hasYours && !personal?.saved) return null;

  return (
    <section className="flex flex-col gap-4">
      {/* TMDB's watch data comes from JustWatch, which asks to be credited wherever it is shown. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <Heading as="h2">{t("heading")}</Heading>
        <span className="text-xs text-ink/60">{t("credit")}</span>
      </div>
      {personal && (
        <p className="-mt-2 text-sm text-ink/60">
          {t.rich("country", {
            country: personal.country,
            saved: personal.saved ? "yes" : "no",
            link: (chunks) => (
              <Link className="text-ink underline underline-offset-4" href={paths.profiles("where-to-watch")}>
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      <div className="flex flex-col gap-3">
        {hasYours && <ProviderRow label={t("yours")} providers={yours} link={link} />}
        {yours?.length === 0 && hasPublic && <p className="text-sm text-ink/60">{t("notOnYours")}</p>}
        {!hasPublic && !hasYours && <p className="text-sm text-ink/60">{t("noInfo")}</p>}
        <ProviderRow label={t("stream")} providers={flatrate} link={link} />
        <ProviderRow label={t("rent")} providers={rent} link={link} />
        <ProviderRow label={t("buy")} providers={buy} link={link} />
      </div>
    </section>
  );
}

export default WatchProviders;
