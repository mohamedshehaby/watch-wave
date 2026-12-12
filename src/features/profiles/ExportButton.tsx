"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Button, Spinner, toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import { downloadBlob } from "@/features/common/downloadBlob";
import { todayIso } from "@/lib/utils";

/**
 * "Download your data": fetches the export and saves it. Never a link (it would be prefetched) and never a bare
 * `<a href download>` (an error answer would be saved as the file).
 */
export default function ExportButton() {
  const router = useRouter();
  const t = useTranslations("account.client.export");
  const tA11y = useTranslations("common.a11y");
  const [pending, setPending] = React.useState(false);

  async function download() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(paths.exportLibrary(), { cache: "no-store" });
      if (response.ok) {
        const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
        downloadBlob(await response.blob(), name ?? `watch-wave-${todayIso()}.json`);
      } else if (response.status === 401) {
        router.refresh(); // signed out meanwhile: the page redirects to /auth
      } else if (response.status === 429) {
        toast.danger(t("rateLimited"));
      } else {
        toast.danger(t("failed"));
      }
    } catch {
      toast.danger(t("failed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Button isPending={pending} onPress={download} variant="secondary">
      {pending && <Spinner color="current" size="sm" aria-label={tA11y("loading")} />}
      {t("download")}
    </Button>
  );
}
