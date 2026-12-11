"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, toast } from "@heroui/react";
import { useSaveFailedToast } from "@/features/common/saveFailedToast";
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
      toast.success(result.region ? "Saved your country and services." : "Cleared your country and services.");
    },
    onError: () => saveFailedToast(),
  });

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <p className="text-sm text-white/60">
        Titles count as on your services when they&apos;re included with your subscription or free. Rentals and
        purchases don&apos;t count. Streaming data by JustWatch.
      </p>
      <CountryPicker
        regions={regions}
        value={region}
        onChange={(code) => {
          setRegion(code);
          setHint(false);
          setInvalid(false);
        }}
        description={hint ? "Suggested from your location. Nothing is saved until you press Save." : undefined}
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
          Couldn&apos;t load streaming services. Try again later.
        </p>
      )}
      {unlisted > 0 && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>
              {unlisted === 1
                ? "1 service you picked isn't listed for this country and will be removed when you save."
                : `${unlisted} services you picked aren't listed for this country and will be removed when you save.`}
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {invalid && (
        <p className="text-sm text-danger" role="alert">
          Choose a country from the list and at most 50 services.
        </p>
      )}
      <div className="flex gap-3">
        {/* Not "Save": signed-in/account.mjs clicks the name form's "Save" by exact name. */}
        <Button
          isDisabled={!ready}
          isPending={save.isPending}
          onPress={() => save.mutate({ region, providerIds: kept })}
        >
          Save country and services
        </Button>
        <Button
          isDisabled={save.isPending}
          onPress={() => save.mutate({ region: null, providerIds: [] })}
          variant="tertiary"
        >
          Clear
        </Button>
      </div>
    </div>
  );
}

export default WhereToWatchForm;
