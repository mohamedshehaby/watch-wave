import MovieDetailsView from "@/features/movies/MovieDetailsView";

export default async function MovieDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MovieDetailsView id={id} />;
}
