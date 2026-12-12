import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RatingStars from "./RatingStars";

// The Arabic page: Arabic messages inside a right-to-left document (vitest.setup.ts renders English otherwise).
vi.mock("next-intl", async () => {
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never }),
  };
});

describe("RatingStars on an Arabic page", () => {
  it("keeps star 1 on the left: the star row is left-to-right inside the right-to-left page", () => {
    render(
      <div dir="rtl" lang="ar">
        <RatingStars value={3} onSelect={() => {}} />
      </div>,
    );
    const group = screen.getByRole("group", { name: "تقييمك" });
    expect(group).toHaveAttribute("dir", "ltr");
    const stars = within(group).getAllByRole("button");
    // Every star takes its direction from the group, not from the page, and they run 1 to 10.
    for (const star of stars) expect(star.closest("[dir]")).toBe(group);
    expect(stars.map((b) => b.getAttribute("aria-label"))).toEqual(
      Array.from({ length: 10 }, (_, i) => `تقييم ${i + 1} من 10`),
    );
    expect(screen.getByRole("button", { name: "مسح التقييم" }).closest("[dir]")).toHaveAttribute("dir", "rtl");
  });
});
