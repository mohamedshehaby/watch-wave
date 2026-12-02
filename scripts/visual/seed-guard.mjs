// Pure guard for seed-e2e-user.mjs: decides whether a known-password user may be
// created. Reasons are fixed text; they never echo a URL, host, user or password.
/** @param {Record<string, string | undefined>} env @returns {{ ok: true } | { ok: false, reason: string }} */
export function seedAllowed(env) {
  const no = (reason) => ({ ok: false, reason });
  if (env.NEON_BRANCH !== 'your-library-dev') return no('NEON_BRANCH is not your-library-dev');
  const ep = env.NEON_DEV_ENDPOINT;
  if (!ep || !/^ep-[a-z0-9-]+$/.test(ep)) return no('NEON_DEV_ENDPOINT is missing or malformed');

  const host = (name) => {
    try {
      return env[name] ? new URL(env[name]).hostname : null;
    } catch {
      return null;
    }
  };
  const pooled = host('DATABASE_URL');
  const direct = host('DATABASE_URL_UNPOOLED');
  if (!pooled) return no('DATABASE_URL is missing or not a URL');
  if (!direct) return no('DATABASE_URL_UNPOOLED is missing or not a URL');
  if (!direct.startsWith(`${ep}.`)) return no('DATABASE_URL_UNPOOLED host is not the dev endpoint');
  if (!pooled.startsWith(`${ep}.`) && !pooled.startsWith(`${ep}-pooler.`))
    return no('DATABASE_URL host is not the dev endpoint');
  return { ok: true };
}
