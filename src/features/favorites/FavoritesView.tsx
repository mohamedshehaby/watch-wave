import React from "react";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getFavorites } from "@/lib/actions/favorites";
import { getRatingMap } from "@/lib/actions/ratings";

async function FavoritesView() {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  const [favorites, ratingMap] = await Promise.all([getFavorites(), getRatingMap()]);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <Heading as="h2">My Favorites</Heading>
      <FavoritesGrid favorites={favorites} ratingMap={ratingMap} />
    </Container>
  );
}

export default FavoritesView;
