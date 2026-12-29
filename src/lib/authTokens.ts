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
 * The same table throttles signed-in library work per user:
 * - 150 import batches / hour: one 10,000-row file (100 batches), its retry pass and a smaller file; a batch
 *   is at most 100 rows and 200 TMDB lookups, so one account causes at most 30,000 TMDB calls an hour.
 * - 20 exports / hour: a whole-library read is the heaviest query a user can ask for.
 * - 10 password changes / hour: every attempt, right or wrong, so a stolen session cannot guess the current
 *   password faster than sign-in allows.
 * - 900 Tuner relay leases / hour: a row is not one request but one lease of `TUNER_LIMITS.lease` (20)
 *   relay requests bought by a server instance (`src/lib/tunerLimits.ts`), so 18,000 requests an hour
 *   (5 a second, two HLS streams with separate audio) cost at most 900 inserts, not one per segment.
 * - 3,600 Tuner relay leases / hour for the whole site, every account and server instance together (one
 *   shared key, counted with each user's lease): 72,000 relay requests an hour, 20 a second. One live HLS
 *   stream with separate audio at 2 s segments is 120 requests a minute, 360 leases an hour, so that is ten
 *   such streams at once, sixty ordinary ones (6 s segments, one rendition: 60 leases an hour), or four
 *   accounts at their own limit. It bounds requests, not bytes: at HLS sizes (a 2 s segment at 8 Mbit/s is
 *   2 MB, every other request a playlist) it is about 72 GB an hour, and the worst case, every request a
 *   response cut at `TUNER_LIMITS.responseBytes` (128 MiB), is about 8.8 TiB an hour, which each account's
 *   byte budget (about 6 GiB in an hour on one instance) lets only some 1,500 account-instances reach.
 * - 600 episode writes / hour: only a call that adds rows counts ("Mark season watched" is one call per 500 episodes, a tick
 *   is one). Ten a minute for a whole hour is more than a person catching up on a long show clicks; it holds
 *   a scripted account to 600 calls of at most 500 rows.
 * - 5 "your password was changed" notices per email / hour: its own key, so three anonymous forgot-password
 *   requests (the auth-email budget) cannot silence the notice a real change should send.
 * Every window must stay within THROTTLE_RETENTION_MS, which is what the pruning keeps.
 */
export const AUTH_LIMITS = {
  signInPerEmail: { limit: 10, windowMs: 15 * MINUTE },
  signInPerIp: { limit: 30, windowMs: 15 * MINUTE },
  signUpPerIp: { limit: 10, windowMs: HOUR },
  importPerUser: { limit: 150, windowMs: HOUR },
  exportPerUser: { limit: 20, windowMs: HOUR },
  passwordPerUser: { limit: 10, windowMs: HOUR },
  tunerLeasePerUser: { limit: 900, windowMs: HOUR },
  tunerLeaseGlobal: { limit: 3600, windowMs: HOUR },
  episodesPerUser: { limit: 600, windowMs: HOUR },
  passwordNoticePerEmail: { limit: 5, windowMs: HOUR },
} as const;
const THROTTLE_RETENTION_MS = HOUR;

/**
 * The unit an IP is throttled by: an IPv4 address as is (also when IPv4-mapped, ::ffff:a.b.c.d), an IPv6
 * address by its /64, since one client routinely holds a whole /64 and could rotate through it. Anything
 * unparseable is returned unchanged.
 */
export function ipBucket(raw: string): string {
  const ip = raw.trim().replace(/%.*$/, "").toLowerCase();
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped) return mapped[1];
  // A trailing dotted quad (e.g. 64:ff9b::1.2.3.4) stands for the last two hextets.
  const v6 = ip.replace(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, (_, a, b, c, d) =>
    `${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`,
  );
  const halves = v6.split("::");
  if (halves.length > 2) return raw;
  const part = (h: string) => (h ? h.split(":") : []);
  const [head, tail] = [part(halves[0]), part(halves[1] ?? "")];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return raw;
  const hextets = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (!hextets.every((h) => /^[0-9a-f]{1,4}$/.test(h))) return raw;
  return `${hextets.slice(0, 4).map((h) => parseInt(h, 16).toString(16)).join(":")}::/64`;
}

const emailKey = (purpose: string, email: string) => `${purpose}:${hashToken(email.trim().toLowerCase())}`;
const userKey = (purpose: string, userId: string) => `${purpose}:${hashToken(userId)}`;
const ipKey = (purpose: string, ip: string) => `${purpose}:${hashToken(ipBucket(ip))}`;

export const PRUNE_ONE_IN = 50;

/**
 * Deletes rows older than the longest window on about 1 call in PRUNE_ONE_IN: createdAt has no index of its
 * own, so a scan per request would be waste. Rows past their window are never counted anyway, so pruning
 * late only costs space; the table still holds little more than an hour of traffic.
 */
export async function pruneThrottle(random: () => number = Math.random): Promise<void> {
  if (random() >= 1 / PRUNE_ONE_IN) return;
  await db.authEmailRequest.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - THROTTLE_RETENTION_MS) } } });
}

type Rule = { key: string; limit: number; windowMs: number };

/**
 * Sliding-window throttle on the AuthEmailRequest table. Insert first, then count (own rows included), so a
 * parallel burst cannot all see a low count: whoever counts sees every row already inserted. Over the limit,
 * it deletes exactly the rows it inserted and refuses, so refused attempts do not count. Keys are
 * purpose-prefixed hashes, so the table holds no raw email or IP.
 */
async function consume(rules: Rule[]): Promise<boolean> {
  await pruneThrottle();
  const now = Date.now();
  const rows = await db.authEmailRequest.createManyAndReturn({
    data: rules.map(({ key }) => ({ key })),
    select: { id: true },
  });
  for (const { key, limit, windowMs } of rules) {
    const count = await db.authEmailRequest.count({ where: { key, createdAt: { gt: new Date(now - windowMs) } } });
    if (count > limit) {
      await db.authEmailRequest.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
      return false;
    }
  }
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

/** Records one import batch for the user, or refuses it at the hourly limit. A database error throws. */
export function allowImportBatch(userId: string): Promise<boolean> {
  return consume([{ key: userKey("import-user", userId), ...AUTH_LIMITS.importPerUser }]);
}

/** Records one library export for the user, or refuses it at the hourly limit. A database error throws. */
export function allowExport(userId: string): Promise<boolean> {
  return consume([{ key: userKey("export-user", userId), ...AUTH_LIMITS.exportPerUser }]);
}

/** Records one change-password attempt for the user, or refuses it at the hourly limit. A database error throws. */
export function allowPasswordChange(userId: string): Promise<boolean> {
  return consume([{ key: userKey("password-user", userId), ...AUTH_LIMITS.passwordPerUser }]);
}

/** The one key every Tuner lease is also counted under: no identity in it, so nothing to hash. */
const TUNER_GLOBAL_KEY = "tuner-all";

/**
 * Records one lease of Tuner relay requests for the user, or refuses it at the user's hourly limit or at
 * the whole site's (a refused lease counts against neither). A database error throws.
 */
export function allowTunerLease(userId: string): Promise<boolean> {
  return consume([
    { key: userKey("tuner-user", userId), ...AUTH_LIMITS.tunerLeasePerUser },
    { key: TUNER_GLOBAL_KEY, ...AUTH_LIMITS.tunerLeaseGlobal },
  ]);
}

/** Records one episode write that adds rows for the user, or refuses it at the hourly limit. A database error throws. */
export function allowEpisodeWrite(userId: string): Promise<boolean> {
  return consume([{ key: userKey("episodes-user", userId), ...AUTH_LIMITS.episodesPerUser }]);
}

/** Records one "your password was changed" notice for the address, or refuses it at the hourly limit. */
export function allowPasswordNotice(email: string): Promise<boolean> {
  return consume([{ key: emailKey("notice-email", email), ...AUTH_LIMITS.passwordNoticePerEmail }]);
}
