import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import NotesSearch from "@/features/notes/NotesSearch";
import Biography from "@/features/people/Biography";
import { getNotesPage, type NoteRow } from "@/lib/actions/notes";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { posterUrl } from "@/lib/tmdb/images";
import { formatDate, todayIso } from "@/lib/utils";

const PREVIEW_LENGTH = 400;

function NoteItem({ note }: { note: NoteRow }) {
  const locale = useLocale();
  const t = useTranslations("notes.page");
  const src = posterUrl(note.posterPath, "w92");
  const edited = todayIso(note.updatedAt);
  return (
    <li className="flex gap-4 rounded-[14px] bg-surface-secondary/40 p-3">
      <div className="relative h-[69px] w-[46px] shrink-0 overflow-hidden rounded-[8px] bg-surface-secondary">
        {src && <Image fill sizes="46px" alt="" className="object-cover" src={src} />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 wrap-anywhere">
        <div className="flex flex-col">
          <Link prefetch={false}
            href={note.mediaType === "movie" ? paths.movieDetails(note.tmdbId) : paths.seriesDetails(note.tmdbId)}
            className="self-start font-medium text-ink underline-offset-4 hover:underline"
            dir="auto"
          >
            {note.title}
          </Link>
          <span className="text-xs text-ink/60">
            {t.rich("edited", {
              date: formatDate(edited, locale) ?? "",
              time: (chunks) => <time dateTime={edited}>{chunks}</time>,
            })}
          </span>
        </div>
        <div dir="auto">
          <Biography text={note.body} limit={PREVIEW_LENGTH} />
        </div>
      </div>
    </li>
  );
}

async function NotesView({ q, page }: { q: string; page: number }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [{ items, total, pageSize }, t] = await Promise.all([getNotesPage(page, q), getTranslations("notes.page")]);
  const pages = Math.ceil(total / pageSize);
  if (items.length === 0 && total > 0) redirect(await localized(paths.notes({ q, page: pages })));

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{t("heading")}</h1>
      {(total > 0 || q) && <NotesSearch q={q} />}
      {total === 0 ? (
        <p className="py-16 text-center text-ink/60 wrap-anywhere">
          {q ? t("noMatches", { q }) : t("empty")}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((note) => (
              <NoteItem key={`${note.mediaType}:${note.tmdbId}`} note={note} />
            ))}
          </ul>
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default NotesView;
