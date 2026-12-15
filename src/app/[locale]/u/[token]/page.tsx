import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import PublicProfileView from "@/features/profiles/PublicProfileView";
import { buildMetadata } from "@/lib/metadata";
import { getPublicProfile } from "@/lib/queries/publicProfile";

// Read on every request, never cached, so turning the profile off 404s the link at once. No loading.tsx
// anywhere under app/[locale]/u/: it would turn the notFound() of a revoked link into a streamed 200.
export const dynamic = "force-dynamic";

// Out of search results (robots.txt still lets chat apps fetch a preview); the token is in the path,
// so it is never sent on in a Referer.
const UNLISTED: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const [{ token }, t, locale] = await Promise.all([params, getTranslations("account.publicPage"), getLocale()]);
  const profile = await getPublicProfile(token).catch((e: unknown) => {
    console.warn("public profile metadata unavailable", e);
    return null;
  });
  const meta = profile
    ? buildMetadata({
        title: t("metaTitle", { name: profile.name }),
        description: t("footer"),
        image: profile.topRated[0]?.posterPath,
        locale,
      })
    : buildMetadata({ title: t("metaFallback"), locale });
  return { ...meta, ...UNLISTED };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PublicProfileView token={token} />;
}
