import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localized } from "@/i18n/server";
import { Avatar } from "@heroui/react";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import ListSkeleton from "@/components/ListSkeleton";
import { paths } from "@/app/paths";
import FollowButton from "@/features/following/FollowButton";
import FollowFeed from "@/features/following/FollowFeed";
import { getFollowedPeople } from "@/lib/actions/follows";
import { getWatchedKeys } from "@/lib/actions/watchStatus";
import { MAX_FEED_PEOPLE } from "@/lib/follows";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { profileUrl } from "@/lib/tmdb/images";
import { departmentKey } from "@/lib/types";
import { initials } from "@/lib/utils";

async function FollowingView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [people, watched, t, tDepartments] = await Promise.all([
    getFollowedPeople(),
    getWatchedKeys(),
    getTranslations("people.following"),
    getTranslations("common.departments"),
  ]);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{t("heading")}</h1>
      {people.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-ink/60">
          <p>{t("empty")}</p>
          <p className="text-sm">
            {t("emptyHint")}
          </p>
          <p className="flex gap-6 text-sm">
            <Link href={paths.people()} className="text-ink underline-offset-4 hover:underline">
              {t("browse")}
            </Link>
            <Link href={paths.trending({ type: "person" })} className="text-ink underline-offset-4 hover:underline">
              {t("trending")}
            </Link>
          </p>
        </div>
      ) : (
        <>
          <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
            <FollowFeed people={people.slice(0, MAX_FEED_PEOPLE)} watched={watched} />
          </Suspense>
          {people.length > MAX_FEED_PEOPLE && (
            <p className="text-sm text-ink-a50">
              {t("capped", { count: MAX_FEED_PEOPLE })}
            </p>
          )}
          <section className="flex flex-col gap-4">
            <Heading as="h2">{t("people", { count: people.length })}</Heading>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((person) => {
                const src = profileUrl(person.profilePath, "w185");
                // TMDB's department is English in every language; one it adds later is shown as sent.
                const department = departmentKey(person.knownForDepartment);
                return (
                  <li
                    key={person.personId}
                    className="flex items-center gap-3 rounded-[14px] bg-surface-secondary/40 p-2 pe-3"
                  >
                    <Avatar aria-hidden className="shrink-0">
                      {src && <Avatar.Image alt="" src={src} />}
                      <Avatar.Fallback>{initials(person.name)}</Avatar.Fallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link prefetch={false}
                        href={paths.person(person.personId)}
                        dir="auto"
                        className="truncate text-sm font-medium text-ink/90 underline-offset-4 hover:underline"
                      >
                        {person.name}
                      </Link>
                      {person.knownForDepartment && (
                        <span className="truncate text-xs text-ink/60">
                          {department ? tDepartments(department) : person.knownForDepartment}
                        </span>
                      )}
                    </div>
                    {/* Unfollowing keeps the row (one more press undoes a mis-tap); it is gone next visit. */}
                    <FollowButton {...person} initialFollowing refreshOnSave={false} />
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </Container>
  );
}

export default FollowingView;
