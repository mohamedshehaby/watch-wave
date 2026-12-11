import type { Metadata } from "next";
import PeopleView from "@/features/people/PeopleView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";

export const metadata: Metadata = buildMetadata({
  title: "Popular People",
  description: "The actors, directors and creators people are looking up right now.",
});

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  return <PeopleView page={parsePage(page)} />;
}
