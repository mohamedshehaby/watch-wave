import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextCoreWebVitals,
  // `eslint .` replaces `next lint`, which only ever looked at src/ — keep
  // build output and dot-directories (tooling, not app code) out of scope.
  // public/tuner is another project's minified build (see its README).
  globalIgnores(["**/.*/", "out/**", "build/**", "next-env.d.ts", "public/tuner/**"]),
  // Navigation must keep the visitor in their language (`/ar/...`): see src/i18n/navigation.ts.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/i18n/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/link",
              message: "Import { Link } from '@/i18n/navigation' so the link keeps the visitor's language.",
            },
            {
              name: "next/navigation",
              importNames: ["useRouter", "usePathname"],
              message: "Import useRouter/usePathname from '@/i18n/navigation' so navigation keeps the visitor's language.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='redirect'][arguments.0.type!='AwaitExpression']",
          message: "Write redirect(await localized(href)) (from '@/i18n/server') so the redirect keeps the visitor's language.",
        },
        {
          selector:
            "JSXOpeningElement[name.name='a'] > JSXAttribute[name.name='href'] > JSXExpressionContainer > CallExpression[callee.object.name='paths']",
          message: "A raw <a href={paths.*()}> drops the visitor's language: use Link from '@/i18n/navigation', or localizeHref(href, locale) when it must be a plain anchor.",
        },
        {
          selector:
            ":matches(CallExpression[callee.object.property.name='location'], CallExpression[callee.object.name='location']) > CallExpression.arguments[callee.object.name='paths']",
          message: "Wrap the href in localizeHref(href, locale) (from '@/i18n/href') so a full page load keeps the visitor's language.",
        },
      ],
    },
  },
]);
