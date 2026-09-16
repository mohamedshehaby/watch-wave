import React from "react";
import Pagination from "@/components/Pagination";
import PersonCard from "@/features/people/PersonCard";
import type { Paginated, PersonSummary } from "@/lib/types";

function PeopleGrid({ people }: { people: Paginated<PersonSummary> }) {
  if (people.items.length === 0) {
    return <p className="py-16 text-center text-white/60">No people to show right now.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {people.items.map((person) => (
          <PersonCard key={person.id} person={person} />
        ))}
      </div>
      <Pagination total={people.totalPages} />
    </div>
  );
}

export default PeopleGrid;
