import React from "react";
import { getTranslations } from "next-intl/server";
import Container from "@/components/Container";
import PeopleGrid from "@/features/people/PeopleGrid";
import { getPopularPeople } from "@/lib/tmdb/people";

/**
 * Required data: /person/popular has no 404 case (an unknown page is a 4xx
 * from TMDB, not a missing resource), so this never calls notFound() — any
 * failure reaches app/people/error.tsx.
 */
async function PeopleView({ page }: { page: number }) {
  const [people, t] = await Promise.all([getPopularPeople(page), getTranslations("people.list")]);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{t("heading")}</h1>
      <PeopleGrid people={people} />
    </Container>
  );
}

export default PeopleView;
