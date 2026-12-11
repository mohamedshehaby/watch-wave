import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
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
import { initials } from "@/lib/utils";

async function FollowingView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [people, watched] = await Promise.all([getFollowedPeople(), getWatchedKeys()]);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Following</h1>
      {people.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-white/60">
          <p>You&apos;re not following anyone yet.</p>
          <p className="text-sm">
            Follow actors, directors and writers from their page to see their new and upcoming titles here.
          </p>
          <p className="flex gap-6 text-sm">
            <Link href={paths.people()} className="text-white underline-offset-4 hover:underline">
              Browse people
            </Link>
            <Link href={paths.trending({ type: "person" })} className="text-white underline-offset-4 hover:underline">
              Trending people
            </Link>
          </p>
        </div>
      ) : (
        <>
          <Suspense fallback={<ListSkeleton itemsNumber={4} />}>
            <FollowFeed people={people.slice(0, MAX_FEED_PEOPLE)} watched={watched} />
          </Suspense>
          {people.length > MAX_FEED_PEOPLE && (
            <p className="text-sm text-white/50">
              {`Showing titles from the ${MAX_FEED_PEOPLE} people you followed most recently.`}
            </p>
          )}
          <section className="flex flex-col gap-4">
            <Heading as="h2">{`People you follow (${people.length})`}</Heading>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((person) => {
                const src = profileUrl(person.profilePath, "w185");
                return (
                  <li
                    key={person.personId}
                    className="flex items-center gap-3 rounded-[14px] bg-[#27272a]/40 p-2 pr-3"
                  >
                    <Avatar aria-hidden className="shrink-0">
                      {src && <Avatar.Image alt="" src={src} />}
                      <Avatar.Fallback>{initials(person.name)}</Avatar.Fallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link
                        href={paths.person(person.personId)}
                        className="truncate text-sm font-medium text-white/90 underline-offset-4 hover:underline"
                      >
                        {person.name}
                      </Link>
                      {person.knownForDepartment && (
                        <span className="truncate text-xs text-white/60">{person.knownForDepartment}</span>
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
