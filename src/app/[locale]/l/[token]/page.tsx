import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import SharedListView from "@/features/lists/SharedListView";
import { buildMetadata } from "@/lib/metadata";
import { parsePage } from "@/lib/params";
import { getSharedList } from "@/lib/queries/sharedList";

// Read on every request, never cached, so turning sharing off 404s the link at once. No loading.tsx
// anywhere under app/l/: it would turn the notFound() of a revoked link into a streamed 200.
export const dynamic = "force-dynamic";

// Out of search results (robots.txt still lets chat apps fetch a preview); the token is in the path,
// so it is never sent on in a Referer.
const UNLISTED: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const [{ token }, t, locale] = await Promise.all([params, getTranslations("lists.meta"), getLocale()]);
  const list = await getSharedList(token).catch((e: unknown) => {
    console.warn("shared list metadata unavailable", e);
    return null;
  });
  const meta = list
    ? buildMetadata({
        title: list.name,
        description: t("sharedDescription", { count: list.total }),
        image: list.posterPath,
        locale,
      })
    : buildMetadata({ title: t("sharedFallback"), locale });
  return { ...meta, ...UNLISTED };
}

export default async function SharedListPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ token }, { page }] = await Promise.all([params, searchParams]);
  return <SharedListView token={token} page={parsePage(page)} />;
}
