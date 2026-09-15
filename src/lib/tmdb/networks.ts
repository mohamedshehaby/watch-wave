import { tmdbFetch } from "./client";
import type { RawNetwork } from "./types.raw";
import type { Network } from "@/lib/types";

export function mapNetwork(raw: RawNetwork): Network {
  return { id: raw.id, name: raw.name, logoPath: raw.logo_path };
}

/** Required data for /networks/[id]: a 404 here must reach the view as a TmdbError. */
export async function getNetwork(id: string | number): Promise<Network> {
  return mapNetwork(await tmdbFetch<RawNetwork>(`/network/${id}`));
}
