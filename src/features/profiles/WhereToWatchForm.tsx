"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
import { SettingsFooter } from "@/features/profiles/SettingsCard";
import { CountryPicker, ServicesPicker } from "@/features/profiles/WhereToWatchPickers";
import { getServiceCatalogue, setWatchPrefs } from "@/lib/actions/watchPrefs";
import { MAX_SERVICES, type ServiceOption } from "@/lib/whereToWatch";

type Prefs = { region: string | null; providerIds: number[] };

function WhereToWatchForm({
  regions,
  initialRegion,
  suggested,
  savedIds,
  initialCatalogue,
}: {
  /** TMDB's countries, named on the server and sorted by name. */
  regions: { code: string; name: string }[];
  /** The saved country, else the one guessed from the request (never stored until Save), else null. */
  initialRegion: string | null;
  suggested: boolean;
  savedIds: number[];
  initialCatalogue: ServiceOption[];
}) {
  const router = useRouter();
  const t = useTranslations("account.client.whereToWatch");
  const saveFailedToast = useSaveFailedToast();
  const queryClient = useQueryClient();
  const [region, setRegion] = React.useState(initialRegion);
  // Every pick, including ones the current country does not list: switching back brings them back, and the
  // save sends only the listed ones.
  const [picked, setPicked] = React.useState(savedIds);
  const [hint, setHint] = React.useState(suggested);
  const [invalid, setInvalid] = React.useState(false);

  const catalogue = useQuery({
    queryKey: ["serviceCatalogue", region],
    queryFn: async () => {
      const result = await getServiceCatalogue(region!);
      if (!Array.isArray(result)) throw new Error(result.error);
      return result;
    },
    enabled: region !== null,
    initialData: region !== null && region === initialRegion ? initialCatalogue : undefined,
    staleTime: Infinity,
    retry: false,
  });
  const ready = region !== null && catalogue.isSuccess;
  const services = ready ? catalogue.data : [];
  const listed = new Set(services.map((s) => s.id));
  const kept = picked.filter((id) => listed.has(id));
  const unlisted = ready ? picked.length - kept.length : 0;

  const save = useMutation({
    mutationFn: (prefs: Prefs) => setWatchPrefs(prefs),
    onSuccess: (result) => {
      if ("error" in result) {
        setInvalid(result.error === "invalid");
        // Signed out meanwhile: the server view redirects to /auth.
        if (result.error === "unauthenticated") router.refresh();
        return;
      }
      setInvalid(false);
      setHint(false);
      setRegion(result.region);
      setPicked(result.providerIds);
      // useCurrentUser caches with staleTime Infinity; the genre-page switch reads it.
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      router.refresh();
      toast.success(t(result.region ? "saved" : "cleared"));
    },
    onError: () => saveFailedToast(),
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="-mt-2 text-sm text-muted">{t("intro")}</p>
      <CountryPicker
        regions={regions}
        value={region}
        onChange={(code) => {
          setRegion(code);
          setHint(false);
          setInvalid(false);
        }}
        description={hint ? t("suggested") : undefined}
      />
      <ServicesPicker
        catalogue={services}
        value={kept}
        onChange={(ids) => setPicked([...ids, ...picked.filter((id) => !listed.has(id))])}
        isDisabled={!ready}
        atLimit={kept.length >= MAX_SERVICES}
      />
      {catalogue.isError && (
        <p className="text-sm text-danger" role="alert">
          {t("loadFailed")}
        </p>
      )}
      {unlisted > 0 && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{t("unlisted", { count: unlisted })}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {invalid && (
        <p className="text-sm text-danger" role="alert">
          {t("invalid")}
        </p>
      )}
      <SettingsFooter>
        <Button
          isDisabled={save.isPending}
          onPress={() => save.mutate({ region: null, providerIds: [] })}
          variant="tertiary"
        >
          {t("clear")}
        </Button>
        {/* Not "Save": signed-in/account.mjs clicks the name form's "Save" by exact name. */}
        <Button
          isDisabled={!ready}
          isPending={save.isPending}
          onPress={() => save.mutate({ region, providerIds: kept })}
        >
          {t("save")}
        </Button>
      </SettingsFooter>
    </div>
  );
}

export default WhereToWatchForm;
