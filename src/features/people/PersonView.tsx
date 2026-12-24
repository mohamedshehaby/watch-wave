import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import Filmography from "@/features/people/Filmography";
import PersonHero from "@/features/people/PersonHero";
import FollowButton from "@/features/following/FollowButton";
import { TmdbError } from "@/lib/tmdb/client";
import { getPerson, getPersonFilmography } from "@/lib/tmdb/people";
import ExternalLinks from "@/features/common/ExternalLinks";
import { getPersonExternalIds } from "@/lib/tmdb/externalIds";
import { PersonJsonLd } from "@/features/common/JsonLd";

async function PersonFilmography({ id }: { id: string }) {
  const filmography = await getPersonFilmography(id).catch((e: unknown) => {
    console.warn(`filmography unavailable for person ${id}`, e);
    return { movies: [], series: [] };
  });
  return <Filmography filmography={filmography} />;
}

async function PersonLinks({ id, name }: { id: string; name: string }) {
  const links = await getPersonExternalIds(id).catch((e: unknown) => {
    console.warn(`external links unavailable for person ${id}`, e);
    return null;
  });
  if (!links) return null;
  return <ExternalLinks links={links} name={name} />;
}

async function PersonView({ id }: { id: string }) {
  const person = await getPerson(id).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  return (
    <Container className="flex flex-col gap-12 pt-24 lg:pt-32">
      <PersonHero
        person={person}
        action={
          <FollowButton
            personId={person.id}
            name={person.name}
            profilePath={person.profilePath}
            knownForDepartment={person.knownForDepartment}
          />
        }
        links={
          <Suspense fallback={null}>
            <PersonLinks id={id} name={person.name} />
          </Suspense>
        }
      />
      <Suspense fallback={<ListSkeleton itemsNumber={8} />}>
        <PersonFilmography id={id} />
      </Suspense>
      <PersonJsonLd person={person} />
    </Container>
  );
}

export default PersonView;
