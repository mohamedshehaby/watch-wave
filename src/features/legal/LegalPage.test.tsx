import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import LegalPage from "@/features/legal/LegalPage";
import { messages } from "@/i18n/messages";

describe("LegalPage", () => {
  it.each([
    ["privacy", "en"],
    ["terms", "en"],
    ["privacy", "ar"],
    ["terms", "ar"],
  ] as const)("renders every section of /%s in %s, under one h1", async (page, locale) => {
    render(await LegalPage({ page, locale }));
    const text = messages[locale].legal[page];
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(text.title);
    // Both ways: a section in the file that the page leaves out fails, and so does the reverse.
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(
      Object.values(text.sections).map((section) => section.title),
    );
    for (const section of Object.values(text.sections)) {
      for (const paragraph of section.body.split("\n")) expect(screen.getByText(paragraph)).toBeInTheDocument();
    }
  });
});
