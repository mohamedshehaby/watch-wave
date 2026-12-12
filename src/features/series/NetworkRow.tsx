import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { paths } from "@/app/paths";
import { logoUrl } from "@/lib/tmdb/images";
import type { Network } from "@/lib/types";

function NetworkRow({ networks }: { networks: Network[] }) {
  if (networks.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-3">
      {networks.map((network) => {
        const src = logoUrl(network.logoPath, "w185");
        return (
          <li key={network.id}>
            <Link
              href={paths.network(network.id)}
              aria-label={network.name}
              className="flex h-10 items-center gap-2 rounded-[10px] bg-surface-secondary px-3 transition-colors hover:bg-default"
            >
              {src ? (
                <Image
                  width={96}
                  height={24}
                  alt={network.name}
                  className="h-5 w-auto object-contain"
                  src={src}
                />
              ) : (
                <span className="text-sm text-ink/80">{network.name}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default NetworkRow;
