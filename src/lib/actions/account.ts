"use server";

import { z } from "zod";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types";

const nameSchema = z.string().trim().min(1).max(50);

export async function updateName(input: { name: string }): Promise<{ name: string } | { error: "invalid" } | Unauthenticated> {
  const parsed = nameSchema.safeParse(input.name);
  if (!parsed.success) return { error: "invalid" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  await db.user.update({ where: { id: userId }, data: { name: parsed.data } });
  return { name: parsed.data };
}

export async function deleteAccount(input: { confirmEmail: string }): Promise<{ ok: true } | { error: "mismatch" } | Unauthenticated> {
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  const typed = String(input.confirmEmail ?? "").trim().toLowerCase();
  if (!user?.email || user.email.toLowerCase() !== typed) return { error: "mismatch" };
  await db.user.delete({ where: { id: userId } });
  return { ok: true };
}

export async function getLibraryCounts(): Promise<{ favorites: number; watchlist: number; watched: number; ratings: number }> {
  const userId = await currentUserId();
  if (!userId) return { favorites: 0, watchlist: 0, watched: 0, ratings: 0 };
  const [favorites, watchlist, watched, ratings] = await Promise.all([
    db.favorite.count({ where: { userId } }),
    db.watchStatus.count({ where: { userId, status: "WATCHLIST" } }),
    db.watchStatus.count({ where: { userId, status: "WATCHED" } }),
    db.rating.count({ where: { userId } }),
  ]);
  return { favorites, watchlist, watched, ratings };
}
