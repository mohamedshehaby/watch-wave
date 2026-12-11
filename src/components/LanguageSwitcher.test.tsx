import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const gate = vi.hoisted(() => ({ released: false }));
vi.mock("@/i18n/release", () => ({
  get ARABIC_RELEASED() {
    return gate.released;
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/movies/13", useRouter: () => ({}) }));

import LanguageSwitcher from "@/components/LanguageSwitcher";

describe("LanguageSwitcher", () => {
  it("renders nothing until Arabic is released", () => {
    gate.released = false;
    const { container } = render(<LanguageSwitcher />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links to the same page in Arabic once it is", () => {
    gate.released = true;
    render(<LanguageSwitcher />);
    const link = screen.getByRole("link", { name: "العربية" });
    expect(link).toHaveAttribute("href", "/ar/movies/13");
    expect(link).toHaveAttribute("hreflang", "ar");
  });
});
