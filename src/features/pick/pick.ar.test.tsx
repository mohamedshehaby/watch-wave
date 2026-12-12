import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";
import type { PickTitle } from "@/lib/pick";

// The Arabic page: the same components with the Arabic messages (the setup file's mock is English).
vi.mock("next-intl", () => ({
  useLocale: () => "ar",
  useTranslations: (namespace: string) =>
    createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never, timeZone: "UTC" }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/library/StatusControls", () => ({ default: () => null }));
vi.mock("@/features/media/ServicesToggle", () => ({ default: () => null }));
vi.mock("@/features/media/DiscoverFilters", () => ({
  ANY: "any",
  Filter: (p: { label: string; children: React.ReactNode }) => <select aria-label={p.label}>{p.children}</select>,
  Option: (p: { id: string; children: string }) => <option value={p.id}>{p.children}</option>,
}));

import PickCard from "@/features/pick/PickCard";
import PickFilters from "@/features/pick/PickFilters";

const title = (id: number, over: Partial<PickTitle> = {}): PickTitle => ({
  mediaType: "movie", id, title: `Title ${id}`, overview: "Plot", posterPath: null, backdropPath: null,
  rating: 7.25, genres: ["دراما", "جريمة"], year: "2020", runtime: 100, yours: null, ...over,
});

describe("/pick in Arabic", () => {
  it("renders the card in Arabic, announces the next pick, and keeps data-pick", async () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <PickCard titles={[title(1), title(2, { mediaType: "tv", runtime: 45 })]} empty={null} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("region", { name: "اختيارك" })).toHaveAttribute("data-pick", "movie:1");
    expect(screen.getByText("فيلم · 2020 · 1 س 40 د")).toBeInTheDocument();
    expect(screen.getByText("دراما، جريمة")).toBeInTheDocument();
    expect(screen.getByText("Plot")).toHaveAttribute("dir", "auto");
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("dir", "auto");
    expect(screen.getByRole("link", { name: "عرض التفاصيل" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "اختر غيره" }));
    expect(container.querySelector("[data-pick]")).toHaveAttribute("data-pick", "tv:2");
    expect(screen.getByText("مسلسل · 2020 · نحو 45 د للحلقة")).toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent("Title 2، مسلسل، 2020، نحو 45 د للحلقة");
  });

  it("renders the filters in Arabic, with TMDB's genre names as they came", () => {
    render(<PickFilters query={{ genre: "دراما" }} genres={["دراما"]} hasServices={false} />);
    expect(screen.getByLabelText("الفئة")).toBeInTheDocument();
    expect(screen.getByLabelText("المدة")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "حتى 1 س 30 د" })).toHaveValue("90");
    expect(screen.getByRole("option", { name: "دراما" })).toHaveValue("دراما");
    expect(screen.getByRole("link", { name: "مسح عوامل التصفية" })).toBeInTheDocument();
  });
});
