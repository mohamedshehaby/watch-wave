import React from "react";
import { getTranslations } from "next-intl/server";
import { SettingsCard } from "@/features/profiles/SettingsCard";
import PublicProfileControl from "@/features/profiles/PublicProfileControl";
import { getPublicProfileState } from "@/lib/actions/publicProfile";

/** The account page's "Public profile": the switch and, while on, the link. */
async function PublicProfileSection() {
  const [state, t] = await Promise.all([
    // An unmigrated database (or any read failure) leaves the section without its control, never /profiles broken.
    getPublicProfileState().catch((e: unknown) => {
      console.warn("public profile state unavailable", e);
      return null;
    }),
    getTranslations("account.publicProfile"),
  ]);
  return (
    <SettingsCard description={t("description")} id="public-profile" title={t("title")}>
      {state ? <PublicProfileControl token={state.token} /> : <p className="text-sm text-muted">{t("loadFailed")}</p>}
    </SettingsCard>
  );
}

export default PublicProfileSection;
