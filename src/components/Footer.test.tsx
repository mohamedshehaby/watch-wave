import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Footer from "@/components/Footer";

describe("Footer", () => {
  it("carries TMDB's required notice and the JustWatch credit, each linked by name, then the privacy and terms pages", async () => {
    render(await Footer({ locale: "en" }));
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("This product uses the TMDB API but is not endorsed or certified by TMDB.");
    expect(footer).toHaveTextContent("Streaming availability is provided by JustWatch.");
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["TMDB", "https://www.themoviedb.org/"],
      ["JustWatch", "https://www.justwatch.com/"],
      ["Privacy", "/privacy"],
      ["Terms of use", "/terms"],
    ]);
  });

  it("is translated on Arabic pages, keeping both names and links", async () => {
    render(await Footer({ locale: "ar" }));
    const footer = screen.getByRole("contentinfo");
    expect(footer.textContent).not.toMatch(/This product|Streaming/);
    expect(footer).toHaveTextContent("غير مدعوم أو معتمد من TMDB");
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["TMDB", "JustWatch", "الخصوصية", "شروط الاستخدام"]);
  });
});
