// Seeds the signed-in harness user. Usage (from the repo root): node --env-file=.env scripts/visual/seed-e2e-user.mjs
// Writes a random email + password to the gitignored .env.e2e and never prints either.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Guard first, before any import or file write that could touch a database: a
// known-password user must never be created in production.
import { seedAllowed } from './seed-guard.mjs';
const guard = seedAllowed(process.env);
if (!guard.ok) {
  console.error(`refusing to seed: ${guard.reason}`);
  process.exit(1);
}

const envFile = fileURLToPath(new URL('../../.env.e2e', import.meta.url));
if (!existsSync(envFile)) {
  const email = `e2e-${randomBytes(4).toString('hex')}@example.invalid`;
  const password = randomBytes(24).toString('base64url');
  writeFileSync(envFile, `E2E_EMAIL=${email}\nE2E_PASSWORD=${password}\n`, { mode: 0o600 });
}

// Read it back so an existing file wins over freshly generated values.
const creds = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);

if (!creds.E2E_EMAIL || !creds.E2E_PASSWORD) {
  console.error('.env.e2e is missing E2E_EMAIL or E2E_PASSWORD; delete it and re-run the seed');
  process.exit(1);
}

const { PrismaClient } = await import('@prisma/client');
const { default: bcrypt } = await import('bcrypt');
const db = new PrismaClient();
try {
  const data = {
    name: 'E2E Tester',
    hashedPassword: await bcrypt.hash(creds.E2E_PASSWORD, 10),
    image: '',
    emailVerified: new Date(),
    // A run killed half-way through signed-in/where-to-watch.mjs must not leave preferences for the next one.
    watchRegion: null,
    watchProviderIds: [],
  };
  await db.user.upsert({ where: { email: creds.E2E_EMAIL }, update: data, create: { email: creds.E2E_EMAIL, ...data } });
  console.log('e2e user ready');
} catch {
  // Prisma errors can echo query arguments; keep the hash and email out of the log.
  console.error('seeding failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
