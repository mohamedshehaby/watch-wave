import React from "react";
import AccountView from "@/features/profiles/AccountView";
import { buildMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";
export const metadata = buildMetadata({ title: "Account" });

export default function ProfilesPage() {
  return <AccountView />;
}
