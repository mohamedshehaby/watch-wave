import Swiper from "@/components/Swiper";
import type { MediaSummary } from "@/lib/types";

async function Slider({ fetchItems }: { fetchItems: () => Promise<MediaSummary[]> }) {
  return <Swiper medias={await fetchItems()} />;
}

export default Slider;
