"use client";
import { useEffect } from "react";
import Container from "@/components/Container";
import { useTranslations } from "next-intl";

export default function PublicProfileError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations("account.client.publicProfile");
  const tCommon = useTranslations("common.actions");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 pt-32 text-center">
      <p className="text-xl text-ink">{t("pageError")}</p>
      <button
        type="button"
        onClick={retry}
        className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        {tCommon("tryAgain")}
      </button>
    </Container>
  );
}
