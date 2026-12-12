import React from "react";
import { useTranslations } from "next-intl";
import { FaFacebookF, FaGlobe, FaImdb, FaInstagram, FaXTwitter } from "react-icons/fa6";
import type { ExternalLinks as ExternalLinksData } from "@/lib/types";

const ICON_CLASSES =
  "flex h-9 w-9 items-center justify-center rounded-full bg-surface-secondary text-ink/70 transition-colors hover:bg-default hover:text-ink";

interface Service {
  key: keyof ExternalLinksData;
  label: string;
  icon: React.ReactNode;
}

/** Fixed order, so a title with every service always renders the same row. */
const SERVICES: Service[] = [
  { key: "imdb", label: "IMDb", icon: <FaImdb size="18" /> },
  { key: "facebook", label: "Facebook", icon: <FaFacebookF size="16" /> },
  { key: "instagram", label: "Instagram", icon: <FaInstagram size="16" /> },
  { key: "twitter", label: "X", icon: <FaXTwitter size="16" /> },
  { key: "homepage", label: "Official site", icon: <FaGlobe size="16" /> },
];

function ExternalLinks({ links, name }: { links: ExternalLinksData; name: string }) {
  const t = useTranslations("details.links");
  const present = SERVICES.filter((service) => links[service.key] !== null);
  if (present.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-2">
      {present.map((service) => (
        <li key={service.key}>
          <a
            href={links[service.key] as string}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={service.key === "homepage" ? t("officialSite", { name }) : t("on", { name, service: service.label })}
            className={ICON_CLASSES}
          >
            {service.icon}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default ExternalLinks;
