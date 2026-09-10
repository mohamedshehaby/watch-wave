---
name: verify
description: Run the full verification sequence for watch-wave (lint, type check, production build). Use before declaring a change done or opening a PR; there are no tests in this repo, so this is the only automated check.
---

Run these in order from the repo root. Stop at the first failure and report it.

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Notes:
- If `node_modules` is missing, run `npm install` first.
- `npm run build` needs `.env` populated (TMDB and NextAuth vars); a missing env var shows up as a fetch failure during static generation, not a config error. Say so if that is what happened.
- Report the shortest decisive error line for each failure, with the file path, then fix and re-run only the failed step and everything after it.
- Do not "fix" the known quirks listed in CLAUDE.md unless they are the actual cause of the failure.
