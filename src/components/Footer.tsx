import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";

const LINK_CLASSES = "underline underline-offset-2 hover:text-foreground";

/**
 * The data credits, on every page: TMDB's API terms ask for this notice wherever its data is shown, and
 * JustWatch supplies the where-to-watch data. Nothing else lives here (no privacy or terms pages exist).
 */
export default async function Footer({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "common.footer" });

  return (
    <footer className="border-t border-ink/15 px-6 py-6 text-center text-xs leading-5 text-muted">
      <p>
        {t.rich("tmdb", {
          tmdb: (name) => (
            <a className={LINK_CLASSES} href="https://www.themoviedb.org/" rel="noopener noreferrer" target="_blank">
              {name}
            </a>
          ),
        })}
      </p>
      <p>
        {t.rich("justWatch", {
          justwatch: (name) => (
            <a className={LINK_CLASSES} href="https://www.justwatch.com/" rel="noopener noreferrer" target="_blank">
              {name}
            </a>
          ),
        })}
      </p>
    </footer>
  );
}
