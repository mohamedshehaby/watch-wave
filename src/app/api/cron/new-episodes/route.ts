import { createHash, timingSafeEqual } from "node:crypto";
import { logFailure } from "@/lib/authEmails";
import { sendNewEpisodeEmails } from "@/lib/newEpisodeEmails";

// The daily new-episode email (see src/lib/newEpisodeEmails.ts), called by Vercel's cron (vercel.json)
// with `Authorization: Bearer <CRON_SECRET>`. A plain route handler outside the locale segment: the
// caller has no cookies and no language.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The Hobby plan's ceiling; the run stops starting accounts well before it (RUN_BUDGET_MS).
export const maxDuration = 60;

const json = (body: object, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Both sides are hashed first: timingSafeEqual needs equal lengths, and comparing digests does not show
// how long the secret is either.
const digest = (value: string) => createHash("sha256").update(value).digest();
const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

export async function GET(request: Request) {
  // 1. No secret (an empty one counts as none): the job is off, and "Bearer " can never open it.
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: "cronOff" }, 503);
  // 2. Before anything that could tell a stranger how the site is set up.
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return json({ error: "unauthorized" }, 401);
  // 3. Nothing can be sent: answer before any database or TMDB work.
  if (!process.env.RESEND_API_KEY) return json({ skipped: "email off" }, 200);
  // Every email carries an unsubscribe link signed with this; without it none may go out.
  if (!process.env.NEXTAUTH_SECRET) return json({ error: "notConfigured" }, 503);

  try {
    return json(await sendNewEpisodeEmails(), 200);
  } catch (err) {
    // Name and code only: a database error's message can quote a row.
    logFailure("new-episode run", err);
    return json({ error: "internal" }, 500);
  }
}
