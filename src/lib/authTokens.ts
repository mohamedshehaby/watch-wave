import { createHash, randomBytes } from "node:crypto";
import type { AuthTokenPurpose, Prisma } from "@prisma/client";
import db from "@/lib/db";

const HOUR = 60 * 60 * 1000;

export const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  RESET_PASSWORD: HOUR,
  VERIFY_EMAIL: 24 * HOUR,
};

export const EMAIL_LIMIT_PER_HOUR = 3;
export const IP_LIMIT_PER_HOUR = 10;

// SHA-256, not bcrypt: the input is 256 random bits, not a guessable password.
export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// 32 bytes base64url-encoded is exactly 43 characters.
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** Issues a fresh token; the user's older tokens of this purpose (used, expired or not) stop working. */
export async function issueToken(userId: string, purpose: AuthTokenPurpose): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.authToken.deleteMany({ where: { userId, purpose } }),
    db.authToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]) },
    }),
  ]);
  return token;
}

/**
 * Single use: returns the token's user id once, or null if malformed, unknown, wrong purpose, used or expired.
 * Pass a transaction client to roll the consumption back if the caller's later write fails.
 */
export async function consumeToken(
  token: unknown,
  purpose: AuthTokenPurpose,
  client: Prisma.TransactionClient = db,
): Promise<string | null> {
  if (!isWellFormedToken(token)) return null;
  const row = await client.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || row.purpose !== purpose) return null;
  const now = new Date();
  // Conditional update: two racing requests get exactly one winner.
  const { count } = await client.authToken.updateMany({
    where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  return count === 1 ? row.userId : null;
}

/**
 * Per-email and per-IP hourly throttle for auth emails. Records the request when allowed.
 * Keys are hashes, so the table holds no raw email or IP.
 * ponytail: count-then-insert is not atomic; a burst of parallel requests can overshoot by a few.
 */
export async function allowAuthEmail({ email, ip }: { email: string; ip: string | null }): Promise<boolean> {
  const since = new Date(Date.now() - HOUR);
  await db.authEmailRequest.deleteMany({ where: { createdAt: { lt: since } } });
  const keys = [{ key: `email:${hashToken(email.trim().toLowerCase())}`, limit: EMAIL_LIMIT_PER_HOUR }];
  if (ip) keys.push({ key: `ip:${hashToken(ip)}`, limit: IP_LIMIT_PER_HOUR });
  for (const { key, limit } of keys) {
    if ((await db.authEmailRequest.count({ where: { key, createdAt: { gt: since } } })) >= limit) return false;
  }
  await db.authEmailRequest.createMany({ data: keys.map(({ key }) => ({ key })) });
  return true;
}
