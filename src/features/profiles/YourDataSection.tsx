import React from "react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@heroui/react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import ExportButton from "@/features/profiles/ExportButton";

/** The account page's "Your data": import from IMDb or Letterboxd, or download the library. */
export default function YourDataSection() {
  // A Server Component no client file imports, so it may read a server-only section.
  const t = useTranslations("account.data");
  return (
    <section aria-labelledby="your-data" className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold" id="your-data">
        {t("title")}
      </h2>
      <p className="text-muted">{t("description")}</p>
      <div className="flex flex-wrap gap-3">
        <Link className={buttonVariants({ variant: "secondary" })} href={paths.importLibrary()}>
          {t("import")}
        </Link>
        <ExportButton />
      </div>
    </section>
  );
}
