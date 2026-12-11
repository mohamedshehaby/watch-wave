import React from "react";
import ImportView from "@/features/import/ImportView";
import { buildMetadata } from "@/lib/metadata";

// Signed-in only and reads the session; no loading.tsx, so the signed-out redirect stays a real 307.
export const dynamic = "force-dynamic";
export const metadata = buildMetadata({ title: "Import your library" });

export default function ImportPage() {
  return <ImportView />;
}
