import React from "react";
import { redirect } from "next/navigation";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getFavorites } from "@/lib/actions/favorites";

async function FavoritesView() {
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  const favorites = await getFavorites();

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <Heading as="h2">My Favorites</Heading>
      <FavoritesGrid favorites={favorites} />
    </Container>
  );
}

export default FavoritesView;
