import React from "react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import ImportFlow from "@/features/import/ImportFlow";
import ExportButton from "@/features/profiles/ExportButton";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";

/** /import: signed-in only; the files are read in the browser by ImportFlow. */
export default async function ImportView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const t = await getTranslations("import.page");
  const name = (chunks: React.ReactNode) => <span className="text-ink">{chunks}</span>;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex max-w-3xl flex-col gap-3">
        <h1 className="text-3xl font-semibold">{t("heading")}</h1>
        <p className="text-muted">{t("intro")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <ExportButton />
          <span className="text-sm text-muted">{t("exportFirst")}</span>
        </div>
      </div>

      <section aria-labelledby="import-sources" className="flex max-w-3xl flex-col gap-2">
        <h2 className="text-xl font-semibold" id="import-sources">
          {t("sourcesHeading")}
        </h2>
        <ul className="list-disc space-y-1 ps-5 text-muted">
          <li>{t.rich("imdb", { b: name })}</li>
          {/* The file names stay Latin inside the Arabic sentence. */}
          <li>{t.rich("letterboxd", { b: name, file: (chunks) => <bdi>{chunks}</bdi> })}</li>
          <li>
            {t.rich("trakt", { b: name })} {t("traktShows")}
          </li>
        </ul>
      </section>

      <ImportFlow />
    </Container>
  );
}
