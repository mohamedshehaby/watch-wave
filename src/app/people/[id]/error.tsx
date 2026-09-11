"use client";
import Container from "@/components/Container";

export default function PersonError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-white">Could not load this person right now.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </Container>
  );
}
