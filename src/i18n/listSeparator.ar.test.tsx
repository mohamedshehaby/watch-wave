import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Names joined into one line use `common.listSeparator`: ", " in English (MediaCard.test.tsx and
// PersonCard.test.tsx pin that), the Arabic comma here.
vi.mock("next-intl", async () => {
  const actual = await vi.importActual<typeof import("next-intl")>("next-intl");
  const { createTranslator } = await import("use-intl/core");
  const { messages } = await import("@/i18n/messages");
  return {
    ...actual,
    useLocale: () => "ar",
    useTranslations: (namespace?: string) =>
      createTranslator({ locale: "ar", messages: messages.ar, namespace: namespace as never }),
  };
});
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt)} src={String(props.src)} />,
}));

import { ServicesBadge } from "@/features/media/MediaCard";
import PersonCard from "@/features/people/PersonCard";

describe("lists of names in Arabic", () => {
  it("joins the services badge's names with the Arabic comma", () => {
    const providers = ["Netflix", "Max", "Hulu"].map((name, id) => ({ id, name, logoPath: null, priority: id }));
    render(<ServicesBadge providers={providers} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("على خدماتك: ⁨Netflix، Max، Hulu⁩");
  });

  it("joins a person's known-for titles with the Arabic comma", () => {
    render(
      <PersonCard
        person={{ id: 6384, name: "Keanu Reeves", profilePath: null, knownForDepartment: "Acting", knownFor: ["The Matrix", "John Wick"] }}
      />,
    );
    expect(screen.getByText("The Matrix، John Wick")).toBeInTheDocument();
  });
});
