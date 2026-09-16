import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ExternalLinks from "@/features/common/ExternalLinks";
import type { ExternalLinks as ExternalLinksData } from "@/lib/types";

const empty: ExternalLinksData = {
  imdb: null, facebook: null, instagram: null, twitter: null, homepage: null,
};

describe("ExternalLinks", () => {
  it("renders nothing when every link is null", () => {
    const { container } = render(<ExternalLinks links={empty} name="Dune" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders only the services that are present, each labelled and opening in a new tab", () => {
    render(
      <ExternalLinks
        links={{ ...empty, imdb: "https://www.imdb.com/title/tt1", instagram: "https://www.instagram.com/dune" }}
        name="Dune"
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    const imdb = screen.getByRole("link", { name: "Dune on IMDb" });
    expect(imdb).toHaveAttribute("href", "https://www.imdb.com/title/tt1");
    expect(imdb).toHaveAttribute("target", "_blank");
    expect(imdb).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Dune on Instagram" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Facebook/ })).not.toBeInTheDocument();
  });

  it("labels a homepage as the official site rather than 'on Official site'", () => {
    render(<ExternalLinks links={{ ...empty, homepage: "https://dune.com" }} name="Dune" />);
    expect(screen.getByRole("link", { name: "Dune official site" })).toHaveAttribute("href", "https://dune.com");
  });

  it("keeps the fixed service order regardless of which ones are present", () => {
    render(
      <ExternalLinks
        links={{
          imdb: "https://www.imdb.com/title/tt1",
          facebook: "https://www.facebook.com/d",
          instagram: "https://www.instagram.com/d",
          twitter: "https://x.com/d",
          homepage: "https://dune.com",
        }}
        name="Dune"
      />,
    );
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "https://www.imdb.com/title/tt1",
      "https://www.facebook.com/d",
      "https://www.instagram.com/d",
      "https://x.com/d",
      "https://dune.com",
    ]);
  });
});
