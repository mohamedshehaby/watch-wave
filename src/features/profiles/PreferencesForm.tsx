"use client";
import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Description, Switch, toast } from "@heroui/react";
import { useLocale, useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { Filter, Option } from "@/features/media/DiscoverFilters";
import { GenresPicker } from "@/features/profiles/WhereToWatchPickers";
import { localizeHref } from "@/i18n/href";
import { useRouter } from "@/i18n/navigation";
import { setPreferences } from "@/lib/actions/preferences";
import {
  MAX_GENRES,
  PREFERENCE_LANGUAGES,
  START_PAGES,
  toStartPage,
  type Preferences,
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
}: {
  initial: Preferences;
  /** TMDB's catalogues in the page's language. */
  movieGenres: Genre[];
  tvGenres: Genre[];
  welcome?: boolean;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("account.client.preferences");
  const saveFailedToast = useSaveFailedToast();
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = React.useState(initial);
  const [invalid, setInvalid] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const set = (patch: Partial<Preferences>) => setPrefs((current) => ({ ...current, ...patch }));

  // A full load: the language may change, and the home rows are rendered on the server.
  const goHome = (language: Preferences["language"]) => {
    setLeaving(true);
    window.location.assign(localizeHref(paths.home(), language ?? locale));
  };

  const save = useMutation({
    mutationFn: (next: Preferences) => setPreferences(next),
    onSuccess: (result) => {
      if ("error" in result) {
        setInvalid(result.error === "invalid");
        // Signed out meanwhile: the server view redirects to /auth.
        if (result.error === "unauthenticated") router.refresh();
        return;
      }
      setInvalid(false);
      setPrefs(result);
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
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-wrap gap-3">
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
      <Switch isSelected={prefs.hideSpoilers} onChange={(hideSpoilers) => set({ hideSpoilers })}>
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          {t("hideSpoilers.label")}
        </Switch.Content>
        <Description>{t("hideSpoilers.description")}</Description>
      </Switch>
      {invalid && (
        <p className="text-sm text-danger" role="alert">
          {t("invalid")}
        </p>
      )}
      <div className="flex gap-3">
        {/* Not "Save": signed-in/account.mjs clicks the name form's "Save" by exact name. */}
        <Button isPending={busy} onPress={() => save.mutate(prefs)}>
          {t(welcome ? "saveAndContinue" : "save")}
        </Button>
        {welcome && (
          <Button isDisabled={busy} onPress={() => goHome(initial.language)} variant="tertiary">
            {t("skip")}
          </Button>
        )}
      </div>
    </div>
  );
}

export default PreferencesForm;
