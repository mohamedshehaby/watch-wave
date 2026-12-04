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

const MINUTE = 60 * 1000;

/**
 * Sign-in and sign-up throttles. A sign-in attempt is counted before bcrypt runs, and a success clears its
 * email's counter, so the per-email number is effectively failures; the per-IP one counts every attempt.
 * - 10 per email / 15 min: a person mistyping a password never gets near it; caps online guessing of one
 *   account at ~960/day, and lockout heals by itself in 15 min.
 * - 30 per IP / 15 min: room for a household or office NAT and the signed-in harness, stops one IP
 *   spraying passwords across many emails.
 * - 10 sign-ups per IP / hour: "Email already exists" is an oracle; this holds it to 240 probes/day/IP
 *   while leaving room for a shared network and ~10 signed-in harness runs an hour.
 * Every window must stay within THROTTLE_RETENTION_MS, which is what the pruning keeps.
 */
export const AUTH_LIMITS = {
  signInPerEmail: { limit: 10, windowMs: 15 * MINUTE },
  signInPerIp: { limit: 30, windowMs: 15 * MINUTE },
  signUpPerIp: { limit: 10, windowMs: HOUR },
} as const;
const THROTTLE_RETENTION_MS = HOUR;

const emailKey = (purpose: string, email: string) => `${purpose}:${hashToken(email.trim().toLowerCase())}`;
const ipKey = (purpose: string, ip: string) => `${purpose}:${hashToken(ip)}`;

/**
 * Sliding-window throttle on the AuthEmailRequest table: refuses if any key is at its limit, else records
 * one row per key. Keys are purpose-prefixed hashes, so the table holds no raw email or IP. Every call
 * first prunes rows older than the longest window, so the table never holds more than an hour of traffic.
 * ponytail: count-then-insert is not atomic; a burst of parallel requests can overshoot by a few.
 * ponytail: the prune scans createdAt without an index; fine while an hour of rows is small.
 */
type Rule = { key: string; limit: number; windowMs: number };

async function consume(rules: Rule[]): Promise<boolean> {
  const now = Date.now();
  await db.authEmailRequest.deleteMany({ where: { createdAt: { lt: new Date(now - THROTTLE_RETENTION_MS) } } });
  for (const { key, limit, windowMs } of rules) {
    const count = await db.authEmailRequest.count({ where: { key, createdAt: { gt: new Date(now - windowMs) } } });
    if (count >= limit) return false;
  }
  await db.authEmailRequest.createMany({ data: rules.map(({ key }) => ({ key })) });
  return true;
}

/** Per-email and per-IP hourly throttle for auth emails (reset, verification). */
export function allowAuthEmail({ email, ip }: { email: string; ip: string | null }): Promise<boolean> {
  const rules: Rule[] = [{ key: emailKey("email", email), limit: EMAIL_LIMIT_PER_HOUR, windowMs: HOUR }];
  if (ip) rules.push({ key: ipKey("ip", ip), limit: IP_LIMIT_PER_HOUR, windowMs: HOUR });
  return consume(rules);
}

/** Records a credentials sign-in attempt, or refuses it once the email or the IP is at its limit. */
export function allowSignIn(email: string, ip: string | null): Promise<boolean> {
  const rules: Rule[] = [{ key: emailKey("signin-email", email), ...AUTH_LIMITS.signInPerEmail }];
  if (ip) rules.push({ key: ipKey("signin-ip", ip), ...AUTH_LIMITS.signInPerIp });
  return consume(rules);
}

/** A successful sign-in forgets that email's earlier failures (the per-IP count stays). */
export async function clearSignInFailures(email: string): Promise<void> {
  await db.authEmailRequest.deleteMany({ where: { key: emailKey("signin-email", email) } });
}

/** Records a sign-up attempt per IP, or refuses it at the limit. Unthrottled when the IP is unknown. */
export async function allowSignUp(ip: string | null): Promise<boolean> {
  return ip ? consume([{ key: ipKey("signup-ip", ip), ...AUTH_LIMITS.signUpPerIp }]) : true;
}
