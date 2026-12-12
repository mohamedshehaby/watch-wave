import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import KeyCrew from "@/features/common/KeyCrew";
import { CREATOR_JOB, CREW_GROUPS } from "@/lib/types";
import { messages } from "@/i18n/messages";
import type { CrewMember } from "@/lib/types";

const member = (over: Partial<CrewMember>): CrewMember => ({
  id: 1, name: "A Person", job: "Director", profilePath: null, ...over,
});

describe("KeyCrew", () => {
  it("groups a director and writers under their headings, linking each name", () => {
    render(
      <KeyCrew
        crew={[
          member({ id: 1, name: "Destin Daniel Cretton", job: "Director" }),
          member({ id: 2, name: "Erik Sommers", job: "Writer" }),
          member({ id: 3, name: "Chris McKenna", job: "Screenplay" }),
        ]}
      />,
    );
    expect(screen.getByText("Directed by")).toBeInTheDocument();
    expect(screen.getByText("Written by")).toBeInTheDocument();
    expect(screen.queryByText("Created by")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Destin Daniel Cretton" })).toHaveAttribute("href", "/people/1");
    expect(screen.getByRole("link", { name: "Erik Sommers" })).toHaveAttribute("href", "/people/2");
    expect(screen.getByRole("link", { name: "Chris McKenna" })).toHaveAttribute("href", "/people/3");
  });

  it("renders a Created by group for series creators", () => {
    render(<KeyCrew crew={[member({ id: 9813, name: "David Benioff", job: CREATOR_JOB })]} />);
    expect(screen.getByText("Created by")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "David Benioff" })).toHaveAttribute("href", "/people/9813");
    expect(screen.queryByText("Directed by")).not.toBeInTheDocument();
  });

  it("renders nothing for an empty crew list", () => {
    const { container } = render(<KeyCrew crew={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when no crew member matches a known group", () => {
    const { container } = render(<KeyCrew crew={[member({ job: "Producer" })]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("has a message for every crew group, in both languages", () => {
    // CREW_GROUPS keeps English labels for src/lib/follows.ts; a new group without a message would show English on /ar.
    render(<KeyCrew crew={CREW_GROUPS.map((group, id) => member({ id, job: group.jobs[0] }))} />);
    for (const label of Object.values(messages.en.details.crew)) {
      if (label !== ",") expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(Object.keys(messages.en.details.crew)).toHaveLength(CREW_GROUPS.length + 1);
    expect(messages.ar.details.crew.directedBy).toBe("إخراج");
  });
});
