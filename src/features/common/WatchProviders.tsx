import React from "react";
import Image from "next/image";
import Heading from "@/components/Heading";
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
            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[#27272a]"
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
      <span className="w-16 shrink-0 text-sm text-white/60">{label}</span>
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

function WatchProviders({ providers }: { providers: WatchProvidersData }) {
  const { link, flatrate, rent, buy } = providers;
  if (flatrate.length === 0 && rent.length === 0 && buy.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">Where to watch</Heading>
      <div className="flex flex-col gap-3">
        <ProviderRow label="Stream" providers={flatrate} link={link} />
        <ProviderRow label="Rent" providers={rent} link={link} />
        <ProviderRow label="Buy" providers={buy} link={link} />
      </div>
    </section>
  );
}

export default WatchProviders;
