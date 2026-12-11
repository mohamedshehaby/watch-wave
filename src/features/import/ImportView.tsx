import React from "react";
import { redirect } from "next/navigation";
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

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex max-w-3xl flex-col gap-3">
        <h1 className="text-3xl font-semibold">Import your library</h1>
        <p className="text-muted">
          Adds your ratings, watchlist and watched titles, with the dates from your file. Importing never removes
          anything, and a title you&apos;ve already rated here keeps your rating.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <ExportButton />
          <span className="text-sm text-muted">Download your data first if you want a copy of your library as it is now.</span>
        </div>
      </div>

      <section aria-labelledby="import-sources" className="flex max-w-3xl flex-col gap-2">
        <h2 className="text-xl font-semibold" id="import-sources">
          Where to get your files
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>
            <span className="text-white">IMDb:</span> export your Ratings and your Watchlist. Each is a CSV file.
          </li>
          <li>
            <span className="text-white">Letterboxd:</span> export your data from Settings, unzip it, then choose{" "}
            ratings.csv, watched.csv and watchlist.csv together.
          </li>
        </ul>
      </section>

      <ImportFlow />
    </Container>
  );
}
