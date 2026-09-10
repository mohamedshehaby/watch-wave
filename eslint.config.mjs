import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextCoreWebVitals,
  // `eslint .` replaces `next lint`, which only ever looked at src/ — keep
  // build output and dot-directories (tooling, not app code) out of scope.
  globalIgnores(["**/.*/", "out/**", "build/**", "next-env.d.ts"]),
]);
