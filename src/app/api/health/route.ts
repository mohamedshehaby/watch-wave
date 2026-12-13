import db from "@/lib/db";

export const dynamic = "force-dynamic";

const UNCACHED = { "Cache-Control": "no-store" };

/**
 * Uptime probe for `.github/workflows/health.yml`: 200 when the database answers, 503 when it does not.
 * Never returns the error itself (it can quote the connection string); the log has its name and code only.
 */
export async function GET(): Promise<Response> {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers: UNCACHED });
  } catch (error) {
    const { name, code } = (error ?? {}) as { name?: string; code?: string };
    console.error("health check failed", { name, code });
    return Response.json({ ok: false, db: "down" }, { status: 503, headers: UNCACHED });
  }
}
