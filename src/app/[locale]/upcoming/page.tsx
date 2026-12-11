import type { Metadata } from "next";
import UpcomingView from "@/features/upcoming/UpcomingView";
import { buildMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({ title: "Upcoming episodes" });

export default function UpcomingPage() {
  return <UpcomingView />;
}
