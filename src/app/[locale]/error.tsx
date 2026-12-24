"use client";
import { useEffect } from "react";
import Container from "@/components/Container";
import { useTranslations } from "next-intl";

// The boundary for every page with no nearer error.tsx: the home page, the movie and series detail pages,
// the ?list= pages and /auth. An error boundary is not a loading.tsx: it wraps nothing in Suspense, so a
// notFound() below it is still a real HTTP 404.
export default function PageError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations("common");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-ink">{t("errors.page")}</p>
      <button
        type="button"
        onClick={retry}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        {t("actions.tryAgain")}
      </button>
    </Container>
  );
}
