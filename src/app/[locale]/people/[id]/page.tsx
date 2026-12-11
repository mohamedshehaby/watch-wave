import type { Metadata } from "next";
import PersonView from "@/features/people/PersonView";
import { buildMetadata } from "@/lib/metadata";
import { getPerson } from "@/lib/tmdb/people";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const person = await getPerson(id).catch(() => null);
  if (!person) return buildMetadata({ title: "Person" });
  return buildMetadata({ title: person.name, description: person.biography });
}

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PersonView id={id} />;
}
