import { PrismaClient } from "@prisma/client";

declare global {
  var prismaGlobal: PrismaClient | undefined;
}

// Neon suspends an idle compute; waking it can outlast Prisma's 5 s default connect timeout, which failed
// the first request after a quiet spell (sign-up answered "Could not create account"). 15 s is Neon's advice.
export function withConnectTimeout(url: string | undefined): string | undefined {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("connect_timeout")) parsed.searchParams.set("connect_timeout", "15");
    return parsed.toString();
  } catch {
    return url;
  }
}

const db = globalThis.prismaGlobal ?? new PrismaClient({ datasourceUrl: withConnectTimeout(process.env.DATABASE_URL) });

if (process.env.NODE_ENV !== "production") {
  globalThis.prismaGlobal = db;
}

export default db;
