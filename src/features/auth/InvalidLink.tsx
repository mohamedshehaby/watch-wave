import React from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** The bad, used or expired link state shared by the reset and verify pages. Server only (`auth.page`). */
function InvalidLink({ href, action }: { href: string; action: string }) {
  const t = useTranslations("auth.page");
  return (
    <p className="text-neutral-300">
      {t("invalidLink")}{" "}
      <Link className="text-white underline" href={href}>
        {action}
      </Link>
    </p>
  );
}

export default InvalidLink;
