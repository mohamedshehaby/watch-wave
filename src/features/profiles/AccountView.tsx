import React from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import AccountNameForm from "@/features/profiles/AccountNameForm";
import AccountDangerZone from "@/features/profiles/AccountDangerZone";
import PreferencesSection from "@/features/profiles/PreferencesSection";
import SecuritySection from "@/features/profiles/SecuritySection";
import YourDataSection from "@/features/profiles/YourDataSection";
import VerifyEmailBanner from "@/features/profiles/VerifyEmailBanner";
import WhereToWatchSettings from "@/features/profiles/WhereToWatchSettings";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getLibraryCounts } from "@/lib/actions/account";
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
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-semibold">{t("title")}</h1>

      {/* OAuth users are vouched for by their provider and never see this. */}
      {user.hasPassword && !user.emailVerified && <VerifyEmailBanner />}

      <div className="flex items-center gap-4">
        {/* Plain markup: HeroUI's dot-notation parts are client exports and cannot be used from a Server Component. */}
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="" className="size-16 rounded-full object-cover" src={user.image} />
        ) : (
          <div
            aria-hidden="true"
            className="flex size-16 items-center justify-center rounded-full bg-surface text-xl font-semibold"
          >
            {initials(name)}
          </div>
        )}
        <div>
          <p className="text-xl font-semibold">
            <bdi>{name}</bdi>
          </p>
          <p className="text-muted">
            <bdi dir="ltr">{user.email}</bdi>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.key}
            className="rounded-[14px] bg-surface p-4 transition-opacity hover:opacity-80"
            data-testid={`account-count-${s.key}`}
            href={s.href}
          >
            <span className="block text-2xl font-semibold">{counts[s.key]}</span>
            <span className="text-sm text-muted">{t(`counts.${s.key}`)}</span>
          </Link>
        ))}
      </div>
      <Link className="-mt-5 self-start text-sm text-ink underline-offset-4 hover:underline" href={paths.stats()}>
        {t("seeStats")}
      </Link>

      <AccountNameForm initialName={name} />
      <WhereToWatchSettings user={user} />
      <PreferencesSection />
      <SecuritySection email={user.email ?? ""} hasPassword={user.hasPassword} />
      <YourDataSection />
      <AccountDangerZone email={user.email ?? ""} />
    </Container>
  );
}

export default AccountView;
