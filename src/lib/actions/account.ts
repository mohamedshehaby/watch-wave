"use server";

import bcrypt from "bcrypt";
import { z } from "zod";
import { nameSchema, passwordSchema } from "@/lib/authSchemas";
import { logFailure } from "@/lib/authEmails";
import { allowPasswordChange, clearSignInFailures } from "@/lib/authTokens";
import { currentUserId } from "@/lib/auth/currentUserId";
import db from "@/lib/db";
import type { Unauthenticated } from "@/lib/types";

const confirmSchema = z.object({ confirmEmail: z.string() });

export async function updateName(input: { name: string }): Promise<{ name: string } | { error: "invalid" } | Unauthenticated> {
  const parsed = nameSchema.safeParse(input?.name);
  if (!parsed.success) return { error: "invalid" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  await db.user.update({ where: { id: userId }, data: { name: parsed.data } });
  return { name: parsed.data };
}

export async function deleteAccount(input: { confirmEmail: string }): Promise<{ ok: true } | { error: "mismatch" } | Unauthenticated> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { error: "mismatch" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  const typed = parsed.data.confirmEmail.trim().toLowerCase();
  if (!user?.email || user.email.toLowerCase() !== typed) return { error: "mismatch" };
  try {
    await db.user.delete({ where: { id: userId } });
  } catch (e) {
    // Already gone (double click): the goal is met.
    if ((e as { code?: string })?.code !== "P2025") throw e;
  }
  return { ok: true };
}

/**
 * Runs a security write. A failure is logged by name and code only (a Prisma error can quote its arguments)
 * and rethrown bare, so the form shows its generic error and nothing raw reaches the client or the log.
 */
async function guarded<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    logFailure(what, err);
    throw new Error(`${what} failed`);
  }
}

/**
 * The signed-in password write, the same as resetPassword's: cost-10 hash, and passwordChangedAt, which ends
 * every session signed in before now (see currentUserId), this browser's included: the form signs in again.
 */
// `onlyIfUnset`: the write itself requires no stored hash, so two racing setPassword calls cannot both win
// (the loser's update matches no row: Prisma P2025).
async function writePassword(userId: string, next: string, onlyIfUnset = false): Promise<void> {
  const hashedPassword = await bcrypt.hash(next, 10);
  const [user] = await db.$transaction([
    db.user.update({
      where: onlyIfUnset ? { id: userId, hashedPassword: null } : { id: userId },
      data: { hashedPassword, passwordChangedAt: new Date() },
      select: { email: true },
    }),
    db.authToken.deleteMany({ where: { userId, purpose: "RESET_PASSWORD" } }),
  ]);
  // Best effort, after the commit, as in resetPassword.
  if (user.email) await clearSignInFailures(user.email).catch((err) => logFailure("sign-in counter clear", err));
}

// Answers are codes (`account.client.security.errors.<code>`), never sentences.
export async function changePassword(input: {
  current: string;
  next: string;
}): Promise<{ ok: true } | { error: "wrongPassword" | "passwordTooShort" | "tooManyAttempts" | "noPassword" } | Unauthenticated> {
  const next = passwordSchema.safeParse(input?.next);
  if (!next.success) return { error: "passwordTooShort" };
  const current = z.string().safeParse(input?.current);
  if (!current.success) return { error: "wrongPassword" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  return guarded("password change", async () => {
    // Before the lookup and bcrypt, counting every attempt; a throttle error throws, so it fails closed.
    if (!(await allowPasswordChange(userId))) return { error: "tooManyAttempts" } as const;
    const user = await db.user.findUnique({ where: { id: userId }, select: { hashedPassword: true } });
    if (!user) return { error: "unauthenticated" } as const;
    if (!user.hashedPassword) return { error: "noPassword" } as const;
    if (!(await bcrypt.compare(current.data, user.hashedPassword))) return { error: "wrongPassword" } as const;
    await writePassword(userId, next.data);
    return { ok: true } as const;
  });
}

/** For an account with no password (Google only), so it is not locked to its provider. */
export async function setPassword(input: {
  next: string;
}): Promise<{ ok: true } | { error: "passwordTooShort" | "hasPassword" | "tooManyAttempts" } | Unauthenticated> {
  const next = passwordSchema.safeParse(input?.next);
  if (!next.success) return { error: "passwordTooShort" };
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  return guarded("password set", async () => {
    // Same budget as changePassword: a stolen session must not add passwords and end sessions without limit.
    if (!(await allowPasswordChange(userId))) return { error: "tooManyAttempts" } as const;
    const user = await db.user.findUnique({ where: { id: userId }, select: { hashedPassword: true } });
    if (!user) return { error: "unauthenticated" } as const;
    if (user.hashedPassword) return { error: "hasPassword" } as const;
    try {
      await writePassword(userId, next.data, true);
    } catch (err) {
      if ((err as { code?: string })?.code === "P2025") return { error: "hasPassword" } as const;
      throw err;
    }
    return { ok: true } as const;
  });
}

/** Ends every session signed in before now, this one included, through the same mark a password change leaves. */
export async function signOutEverywhere(): Promise<{ ok: true } | Unauthenticated> {
  const userId = await currentUserId();
  if (!userId) return { error: "unauthenticated" };
  return guarded("sign out everywhere", async () => {
    await db.user.update({ where: { id: userId }, data: { passwordChangedAt: new Date() } });
    return { ok: true } as const;
  });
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
