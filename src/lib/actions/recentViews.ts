"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import { isRecentItem, pickSummary } from "@/lib/recent";
import { RECENT_MAX, type MediaSummary, type RecentItem, type Unauthenticated } from "@/lib/types";

const tmdbPath = z.string().regex(/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|svg)$/).nullable();

// Bounds untrusted client input at the trust boundary. Overlaps isRecentItem on
// purpose: that one checks rows read back (shape only), this one limits what we accept.
const summarySchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  id: z.number().int().positive(),
  title: z.string().min(1).max(300),
  overview: z.string().max(2000),
  posterPath: tmdbPath,
  backdropPath: tmdbPath,
  releaseDate: z.string().max(100),
  rating: z.number().min(0).max(10),
  genres: z.array(z.string().max(40)).max(10),
});

export async function recordRecentView(summary: MediaSummary): Promise<{ ok: true } | Unauthenticated> {
  const parsed = summarySchema.parse(summary);
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };

  const picked = pickSummary(parsed) as unknown as Prisma.InputJsonValue;
  const viewedAt = new Date();
  await db.recentView.upsert({
    where: { userId_mediaType_tmdbId: { userId, mediaType: parsed.mediaType, tmdbId: parsed.id } },
    create: { userId, mediaType: parsed.mediaType, tmdbId: parsed.id, summary: picked, viewedAt },
    update: { summary: picked, viewedAt },
  });

  // ponytail: not transactional; two concurrent views can leave 13 rows until the next write. getRecentViews takes RECENT_MAX, so it never shows.
  const stale = await db.recentView.findMany({
    where: { userId },
    orderBy: { viewedAt: "desc" },
    skip: RECENT_MAX,
    select: { id: true },
  });
  if (stale.length > 0) {
    await db.recentView.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
  }
  return { ok: true };
}

export async function getRecentViews(): Promise<RecentItem[]> {
  const userId = await currentUserId();
  if (!userId) return [];

  const rows = await db.recentView.findMany({
    where: { userId },
    orderBy: { viewedAt: "desc" },
    take: RECENT_MAX,
  });
  return rows
    .map((row) => ({
      ...(typeof row.summary === "object" && row.summary !== null && !Array.isArray(row.summary) ? row.summary : {}),
      viewedAt: row.viewedAt.toISOString(),
    }))
    .filter(isRecentItem);
}
