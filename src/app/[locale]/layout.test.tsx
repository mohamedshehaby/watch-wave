import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "./layout";

vi.mock("next/font/google", () => ({ Inter: () => ({ className: "inter" }), IBM_Plex_Sans_Arabic: () => ({ className: "plex" }) }));
vi.mock("next-intl", () => ({ NextIntlClientProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/providers/providers", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</>, ThemeScript: () => null }));
vi.mock("@/components/Navbar", () => ({ default: () => <header><button type="button">Menu</button></header> }));
// Async, so the static renderer cannot draw it; Footer.test.tsx covers its content.
vi.mock("@/components/Footer", () => ({ default: ({ locale }: { locale: string }) => <footer data-locale={locale} /> }));

async function html(locale: string) {
  const layout = await RootLayout({ children: <h1>Page</h1>, params: Promise.resolve({ locale }) });
  return new DOMParser().parseFromString(renderToStaticMarkup(layout), "text/html");
}

describe("the root layout's shell", () => {
  it("starts with a skip link to <main>, which can take focus", async () => {
    const doc = await html("en");
    const first = doc.body.querySelector("a, button, input, [tabindex]")!;
    expect(first.getAttribute("href")).toBe("#main");
    expect(first.textContent).toBe("Skip to main content");
    // Hidden until focused, so no pixel moves.
    expect(first.className).toMatch(/(^| )sr-only( |$)/);
    expect(first.className).toMatch(/focus:not-sr-only/);
    const main = doc.getElementById("main")!;
    expect(main.tagName).toBe("MAIN");
    expect(main.getAttribute("tabindex")).toBe("-1");
    expect(main.querySelector("h1")).not.toBeNull();
  });

  it("puts the skip link, the bar, <main> and the footer side by side (the open mobile menu makes the others inert)", async () => {
    const doc = await html("en");
    const shell = doc.querySelector("main")!.parentElement!;
    expect(Array.from(shell.children).map((element) => element.tagName)).toEqual(["A", "HEADER", "MAIN", "FOOTER"]);
  });

  it("is in the page's language", async () => {
    const doc = await html("ar");
    expect(doc.querySelector('a[href="#main"]')!.textContent).toBe("تخطَّ إلى المحتوى الرئيسي");
    expect(doc.querySelector("footer")!.getAttribute("data-locale")).toBe("ar");
  });
});
