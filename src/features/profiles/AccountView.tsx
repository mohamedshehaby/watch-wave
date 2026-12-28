import React from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localized } from "@/i18n/server";
import { FaArrowRight } from "react-icons/fa6";
import Container from "@/components/Container";
import AccountSectionNav from "@/features/profiles/AccountSectionNav";
import { SettingsCard } from "@/features/profiles/SettingsCard";
import AccountNameForm from "@/features/profiles/AccountNameForm";
import AccountDangerZone from "@/features/profiles/AccountDangerZone";
import PreferencesSection from "@/features/profiles/PreferencesSection";
import PublicProfileSection from "@/features/profiles/PublicProfileSection";
import SecuritySection from "@/features/profiles/SecuritySection";
import YourDataSection from "@/features/profiles/YourDataSection";
import VerifyEmailBanner from "@/features/profiles/VerifyEmailBanner";
import WhereToWatchSettings from "@/features/profiles/WhereToWatchSettings";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getLibraryCounts } from "@/lib/actions/account";
import { emailConfirmed } from "@/lib/preferences";
import { initials } from "@/lib/utils";

async function AccountView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [counts, t] = await Promise.all([getLibraryCounts(), getTranslations("account.page")]);
  const name = user.name ?? "";
  const stats = [
    { key: "favorites", href: paths.favorites() },
    { key: "watchlist", href: paths.watchlist() },
    { key: "watched", href: paths.watchlist("watched") },
    { key: "ratings", href: paths.watchlist("rated") },
  ] as const;

  return (
    <Container className="max-w-6xl pt-24 lg:pt-32">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">{t("title")}</h1>
        <p className="text-muted">{t("subtitle")}</p>
      </header>

      <div className="mt-6 flex flex-col gap-6 lg:mt-8 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-10">
        <AccountSectionNav />

        <div className="flex min-w-0 max-w-3xl flex-col gap-6">
          <SettingsCard id="profile" title={t("profileTitle")} titleClassName="sr-only">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                {/* Plain markup: HeroUI's dot-notation parts are client exports and cannot be used from a Server Component. */}
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" className="size-16 shrink-0 rounded-full object-cover" src={user.image} />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex size-16 shrink-0 items-center justify-center rounded-full bg-ink/10 text-xl font-semibold"
                  >
                    {initials(name)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xl font-semibold">
                    <bdi>{name}</bdi>
                  </p>
                  <p className="truncate text-muted">
                    <bdi dir="ltr">{user.email}</bdi>
                  </p>
                </div>
              </div>
              <Link
                className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink/80 transition-colors hover:bg-ink/5 hover:text-ink"
                href={paths.stats()}
              >
                {t("seeStats")}
                <FaArrowRight aria-hidden="true" className="size-3 rtl:-scale-x-100" />
              </Link>
            </div>

            {/* OAuth users are vouched for by their provider and never see this. */}
            {!emailConfirmed(user) && <VerifyEmailBanner />}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <Link
                  key={s.key}
                  className="flex flex-col gap-1 rounded-xl bg-ink/[0.06] p-4 transition-colors hover:bg-ink/10"
                  data-testid={`account-count-${s.key}`}
                  href={s.href}
                >
                  <span className="text-2xl font-semibold tabular-nums">{counts[s.key]}</span>
                  <span className="text-sm text-muted">{t(`counts.${s.key}`)}</span>
                </Link>
              ))}
            </div>

            <div className="border-t border-ink/10 pt-5">
              <AccountNameForm initialName={name} />
            </div>
          </SettingsCard>

          <WhereToWatchSettings user={user} />
          <PreferencesSection />
          <PublicProfileSection />
          <SecuritySection email={user.email ?? ""} hasPassword={user.hasPassword} />
          <YourDataSection />
          <SettingsCard danger description={t("danger.description")} id="danger-zone" title={t("danger.title")}>
            <AccountDangerZone email={user.email ?? ""} hasPassword={user.hasPassword} />
          </SettingsCard>
        </div>
      </div>
    </Container>
  );
}

export default AccountView;
