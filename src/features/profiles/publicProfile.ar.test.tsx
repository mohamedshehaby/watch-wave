import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

// The Arabic page: the same components with the Arabic messages (the setup file's mock is English).
const ar = (namespace: string) =>
  createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" });
vi.mock("next-intl", () => ({ useLocale: () => "ar", useTranslations: (namespace: string) => ar(namespace) }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "ar", getTranslations: async (namespace: string) => ar(namespace) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/actions/publicProfile", () => ({ setPublicProfile: vi.fn() }));
const getPublicProfile = vi.fn();
vi.mock("@/lib/queries/publicProfile", () => ({ getPublicProfile: (...a: unknown[]) => getPublicProfile(...a) }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PublicProfileView from "@/features/profiles/PublicProfileView";
import PublicProfileControl from "@/features/profiles/PublicProfileControl";

const TOKEN = "AbC-_0123456789abcdefghijklmnopqrstuvwxyzAB";

describe("the public profile in Arabic", () => {
  it("the page: Arabic heading with the name isolated, counts, rows, rating label and owner note", async () => {
    getPublicProfile.mockResolvedValue({
      name: "Dana",
      isOwner: true,
      counts: { movies: 3, series: 2, episodes: 11, ratings: 1 },
      topRated: [{ mediaType: "movie", tmdbId: 603, title: "The Matrix", posterPath: null, value: 9 }],
      recent: [{ mediaType: "tv", tmdbId: 1438, title: "The Wire", posterPath: null }],
    });
    render(await PublicProfileView({ token: TOKEN }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("اختيارات Dana");
    expect(screen.getByRole("heading", { level: 1 }).querySelector("bdi")).toHaveTextContent("Dana");
    expect(screen.getByText("أفلام شوهدت")).toBeInTheDocument();
    expect(screen.getByText("مسلسلان شوهدا")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "الأعلى تقييمًا" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "شوهد مؤخرًا" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "التقييم: 9 من 10" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "يمكنك إيقافه من صفحة حسابك" })).toBeInTheDocument();
    expect(screen.getByText("ملف شخصي على Watch Wave")).toBeInTheDocument();
  });

  it("the page: “Nothing here yet.” in Arabic", async () => {
    getPublicProfile.mockResolvedValue({
      name: "Dana", isOwner: false, counts: { movies: 0, series: 0, episodes: 0, ratings: 0 }, topRated: [], recent: [],
    });
    render(await PublicProfileView({ token: TOKEN }));
    expect(screen.getByText("لا شيء هنا بعد.")).toBeInTheDocument();
  });

  it("the control: Arabic switch and an /ar link in a left-to-right field", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PublicProfileControl token={TOKEN} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("switch", { name: "مشاركة ملف شخصي عام" })).toBeChecked();
    const field = screen.getByLabelText("رابط الملف الشخصي");
    expect(field).toHaveValue(`${window.location.origin}/ar/u/${TOKEN}`);
    expect(field).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("button", { name: "نسخ الرابط" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "فتح" })).toBeInTheDocument();
  });
});
