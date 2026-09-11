import Swiper from "@/components/Swiper";
import type { MediaSummary, Paginated } from "@/lib/types";

interface SliderProps {
  fetchItems: () => Promise<Paginated<MediaSummary>>;
}

async function Slider({ fetchItems }: SliderProps) {
  const { items } = await fetchItems();
  return <Swiper medias={items} />;
}

export default Slider;
