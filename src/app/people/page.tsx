import PeopleView from "@/features/people/PeopleView";

/** Clamps to >= 1; a missing, non-numeric or out-of-range value falls back to 1.
 * Sub-project D replaces this with `parsePage` from `@/lib/params`. */
function parsePage(raw: string | undefined): number {
  const parsed = Number(raw ?? "1");
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 1;
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  return <PeopleView page={parsePage(page)} />;
}
