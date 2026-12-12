import React from "react";
import { Link } from "@/i18n/navigation";
import { notFound, redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import { getTranslations } from "next-intl/server";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import MediaCard from "@/features/media/MediaCard";
import { LIST_PAGE_SIZE } from "@/lib/customLists";
import { getSharedList, getSharedListPage } from "@/lib/queries/sharedList";
import { getDetailsSettled } from "@/lib/tmdb/details";

/**
 * A shared list, read-only, for anyone with the link, signed in or not. Cards are plain MediaCards (no heart,
 * no rating badge, no Remove) and nothing about the owner is shown; only the owner gets an "Edit list" link.
 */
async function SharedListView({ token, page }: { token: string; page: number }) {
  // null for a malformed, unknown or revoked token: all the same 404.
  const list = await getSharedList(token);
  if (!list) notFound();

  const pages = Math.ceil(list.total / LIST_PAGE_SIZE);
  if (list.total > 0 && page > pages) redirect(await localized(paths.sharedList(token, pages)));

  const { items: rows, ownListId } = await getSharedListPage(token, page);
  const [items, t] = await Promise.all([getDetailsSettled(rows, "shared list item"), getTranslations("lists.shared")]);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex flex-col gap-2">
        <h1 dir="auto" className="break-words text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{list.name}</h1>
        <p className="text-muted">{t("summary", { count: list.total })}</p>
        {ownListId && (
          <p className="text-sm text-muted">
            {t.rich("ownerNote", {
              link: (chunks) => (
                <Link href={paths.list(ownListId)} className="text-ink underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="py-16 text-center text-ink/60">{t("empty")}</p>
      ) : (
        <>
          {items.length === 0 ? (
            <p className="text-ink/60">{t("loadFailed")}</p>
          ) : (
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
              {items.map(({ row, media }) => (
                <MediaCard key={`${row.mediaType}:${row.tmdbId}`} media={media} seenMark={false} />
              ))}
            </div>
          )}
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default SharedListView;
