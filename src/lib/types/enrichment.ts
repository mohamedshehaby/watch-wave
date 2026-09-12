export interface WatchProvider {
  id: number;
  name: string;
  logoPath: string | null;
  priority: number;
}

export interface WatchProviders {
  link: string | null;
  flatrate: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface Review {
  id: string;
  author: string;
  avatarPath: string | null;
  rating: number | null;
  content: string;
  createdAt: string;
  url: string;
}
