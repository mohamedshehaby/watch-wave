"use client";
import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Description, Switch, toast } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { Filter, Option } from "@/features/media/DiscoverFilters";
import { SettingsFooter } from "@/features/profiles/SettingsCard";
import { GenresPicker } from "@/features/profiles/WhereToWatchPickers";
import { localizeHref } from "@/i18n/href";
import { useRouter } from "@/i18n/navigation";
import { setPreferences } from "@/lib/actions/preferences";
import { cn } from "@/lib/utils";
import {
  MAX_GENRES,
  PREFERENCE_LANGUAGES,
  START_PAGES,
  toStartPage,
  type Preferences,
  type PreferencesInput,
} from "@/lib/preferences";

type Genre = { id: number; name: string };

// The language select's "no preference" option; never stored.
const SITE_DEFAULT = "default";

/**
 * The preferences form, on /profiles and (with `welcome`) on /welcome, where both buttons end with a full
 * load of the home page in the chosen language.
 */
function PreferencesForm({
  initial,
  movieGenres,
  tvGenres,
  welcome = false,
  emailVerified = false,
}: {
  initial: Preferences;
  /** TMDB's catalogues in the page's language. */
  movieGenres: Genre[];
  tvGenres: Genre[];
  welcome?: boolean;
  /** Whether the account's address may be emailed (`emailConfirmed`); the new-episode switch needs it to turn on. */
  emailVerified?: boolean;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("account.client.preferences");
  const saveFailedToast = useSaveFailedToast();
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = React.useState(initial);
  // The email switch as the server last answered it: when the form loaded, then after each save. Only a
  // change the user made here is sent, because the unsubscribe link writes that column too and this form
  // may have been open since before. State, not the `initial` prop: another section's router.refresh()
  // renews the prop while `prefs` keeps what is on screen, so against the prop the old value would look
  // like a change and be written back.
  const [storedEmail, setStoredEmail] = React.useState(initial.emailNewEpisodes);
  const [invalid, setInvalid] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const set = (patch: Partial<Preferences>) => setPrefs((current) => ({ ...current, ...patch }));

  // A full load: the language may change, and the home rows are rendered on the server.
  const goHome = (language: Preferences["language"]) => {
    setLeaving(true);
    window.location.assign(localizeHref(paths.home(), language ?? locale));
  };

  // Everything on screen, and the email switch only when the user moved it (see `storedEmail`). On /welcome
  // it is not shown, so it is never sent from there.
  const toSave = (): PreferencesInput => {
    const { emailNewEpisodes, ...rest } = prefs;
    return emailNewEpisodes === storedEmail ? rest : { ...rest, emailNewEpisodes };
  };

  const save = useMutation({
    mutationFn: (next: PreferencesInput) => setPreferences(next),
    onSuccess: (result) => {
      if ("error" in result) {
        setInvalid(result.error === "invalid");
        // Signed out meanwhile: the server view redirects to /auth.
        if (result.error === "unauthenticated") router.refresh();
        return;
      }
      setInvalid(false);
      // The row as stored: ids the server dropped disappear, and an email switch turned off elsewhere shows off.
      setPrefs(result);
      setStoredEmail(result.emailNewEpisodes);
      // Every user's key: the episode cards' "hide spoilers" read.
      void queryClient.invalidateQueries({ queryKey: ["preferences"] });
      if (welcome) return goHome(result.language);
      router.refresh();
      toast.success(t("saved"));
    },
    onError: () => saveFailedToast(),
  });
  const busy = save.isPending || leaving;

  return (
    <div className={cn("flex flex-col gap-5", welcome && "max-w-xl")}>
      {/* Filter's own wrapper is 150px wide, sized for the genre pages' filter row; here each fills its column. */}
      <div className="grid gap-4 sm:grid-cols-2 [&>[data-filter]]:w-full">
        <Filter
          name="pref-language"
          label={t("language.label")}
          value={prefs.language ?? SITE_DEFAULT}
          onSelect={(id) => set({ language: PREFERENCE_LANGUAGES.find((l) => l === id) ?? null })}
        >
          <Option id={SITE_DEFAULT}>{t("language.default")}</Option>
          {PREFERENCE_LANGUAGES.map((language) => (
            <Option key={language} id={language}>
              {t(`language.${language}`)}
            </Option>
          ))}
        </Filter>
        <Filter
          name="pref-start"
          label={t("startPage.label")}
          value={prefs.startPage}
          onSelect={(id) => set({ startPage: toStartPage(id) })}
        >
          {START_PAGES.map((page) => (
            <Option key={page} id={page}>
              {t(`startPage.${page}`)}
            </Option>
          ))}
        </Filter>
      </div>
      <GenresPicker
        type="movie"
        genres={movieGenres}
        value={prefs.movieGenreIds}
        onChange={(movieGenreIds) => set({ movieGenreIds })}
        atLimit={prefs.movieGenreIds.length >= MAX_GENRES}
      />
      <GenresPicker
        type="tv"
        genres={tvGenres}
        value={prefs.tvGenreIds}
        onChange={(tvGenreIds) => set({ tvGenreIds })}
        atLimit={prefs.tvGenreIds.length >= MAX_GENRES}
      />
      {/* The label and its description on the start side, the switch on the end side. */}
      <Switch className="w-full" isSelected={prefs.hideSpoilers} onChange={(hideSpoilers) => set({ hideSpoilers })}>
        <Switch.Content className="w-full justify-between gap-4">
          <span className="font-medium">{t("hideSpoilers.label")}</span>
          <Switch.Control className="shrink-0">
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Content>
        <Description className="ps-0 pe-16">{t("hideSpoilers.description")}</Description>
      </Switch>
      {/* Not on /welcome: an account that has just signed up is never verified yet, so it could not be turned on. */}
      {!welcome && (
        <div className="flex flex-col gap-2">
          <Switch
            className="w-full"
            // Unverified, it cannot be turned on; one that is already on can still be turned off.
            isDisabled={!emailVerified && !prefs.emailNewEpisodes}
            isSelected={prefs.emailNewEpisodes}
            onChange={(emailNewEpisodes) => set({ emailNewEpisodes })}
          >
            <Switch.Content className="w-full justify-between gap-4">
              <span className="font-medium">{t("emailNewEpisodes.label")}</span>
              <Switch.Control className="shrink-0">
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
            <Description className="ps-0 pe-16">{t("emailNewEpisodes.description")}</Description>
          </Switch>
          {/* Outside the switch: a disabled switch dims its own description, and this is the part to read. */}
          {!emailVerified && <p className="pe-16 text-sm text-muted">{t("emailNewEpisodes.unverified")}</p>}
        </div>
      )}
      {invalid && (
        <p className="text-sm text-danger" role="alert">
          {t("invalid")}
        </p>
      )}
      <SettingsFooter>
        {welcome && (
          <Button isDisabled={busy} onPress={() => goHome(initial.language)} variant="tertiary">
            {t("skip")}
          </Button>
        )}
        {/* Not "Save": signed-in/account.mjs clicks the name form's "Save" by exact name. */}
        <Button isPending={busy} onPress={() => save.mutate(toSave())}>
          {t(welcome ? "saveAndContinue" : "save")}
        </Button>
      </SettingsFooter>
    </div>
  );
}

export default PreferencesForm;
