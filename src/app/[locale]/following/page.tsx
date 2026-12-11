import type { Metadata } from "next";
import FollowingView from "@/features/following/FollowingView";
import { buildMetadata } from "@/lib/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({ title: "Following" });

// No loading.tsx: the signed-out redirect must stay a real 307, and the feed streams behind its own Suspense.
export default function FollowingPage() {
  return <FollowingView />;
}
