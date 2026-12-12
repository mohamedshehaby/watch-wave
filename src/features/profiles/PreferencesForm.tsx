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
        <Button isPending={busy} onPress={() => save.mutate(prefs)}>
          {t(welcome ? "saveAndContinue" : "save")}
        </Button>
      </SettingsFooter>
    </div>
  );
}

export default PreferencesForm;
