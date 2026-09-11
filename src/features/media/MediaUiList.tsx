import MediaGrid from "@/features/media/MediaGrid";
import type { MediaList } from "@/lib/types";

interface Props {
  title: string; href?: string; fetchMedias: () => Promise<MediaList>;
  displayCount?: number; showPagination?: boolean; showTitle?: boolean; mediaType: "movie" | "series";
}

export default function MediasUiList({ fetchMedias, mediaType, showTitle: _ignored, ...rest }: Props) {
  const fetchItems = async () => {
    const { medias, totalPages } = await fetchMedias();
    return {
      items: medias.map((m) => ({ ...m, mediaType: mediaType === "movie" ? ("movie" as const) : ("tv" as const) })),
      page: 1, totalPages, totalResults: medias.length,
    };
  };
  return <MediaGrid fetchItems={fetchItems} {...rest} />;
}
