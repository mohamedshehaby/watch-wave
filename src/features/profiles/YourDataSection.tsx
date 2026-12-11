import React from "react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@heroui/react";
import { paths } from "@/app/paths";
import ExportButton from "@/features/profiles/ExportButton";

/** The account page's "Your data": import from IMDb or Letterboxd, or download the library. */
export default function YourDataSection() {
  return (
    <section aria-labelledby="your-data" className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold" id="your-data">
        Your data
      </h2>
      <p className="text-muted">
        Bring your ratings and watchlist from IMDb or Letterboxd, or download everything you&apos;ve saved here.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link className={buttonVariants({ variant: "secondary" })} href={paths.importLibrary()}>
          Import from IMDb or Letterboxd
        </Link>
        <ExportButton />
      </div>
    </section>
  );
}
