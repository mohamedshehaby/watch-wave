import React from "react";
import { FaDownload, FaFileImport } from "react-icons/fa6";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@heroui/react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import ExportButton from "@/features/profiles/ExportButton";
import { SettingsCard, SettingsRow } from "@/features/profiles/SettingsCard";

/** The account page's "Your data": import from IMDb, Letterboxd or Trakt, or download the library. */
export default function YourDataSection() {
  // A Server Component no client file imports, so it may read a server-only section.
  const t = useTranslations("account.data");
  return (
    <SettingsCard description={t("description")} id="your-data" title={t("title")}>
      <SettingsRow
        action={
          <Link className={buttonVariants({ variant: "tertiary" })} href={paths.importLibrary()}>
            {t("import")}
          </Link>
        }
        description={t("importNote")}
        icon={<FaFileImport />}
        title={t("importTitle")}
      />
      <div className="border-t border-ink/10" />
      <SettingsRow action={<ExportButton />} description={t("exportNote")} icon={<FaDownload />} title={t("exportTitle")} />
    </SettingsCard>
  );
}
