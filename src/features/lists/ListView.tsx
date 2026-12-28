import React from "react";
import { notFound, redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import { getLocale, getTranslations } from "next-intl/server";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import LibraryToolbar from "@/features/library/LibraryToolbar";
import { libraryHref } from "@/features/library/libraryHref";
import ListHeaderActions from "@/features/lists/ListHeaderActions";
import ListItemsGrid from "@/features/lists/ListItemsGrid";
import ShareListControl from "@/features/lists/ShareListControl";
import { getListPage } from "@/lib/actions/customLists";
import { isFiltered, type LibraryFind } from "@/lib/libraryFind";
import { getCurrentUser } from "@/lib/queries/apiAuth";

async function ListView({ id, page, find = {} }: { id: string; page: number; find?: LibraryFind }) {
  // Session first: a signed-out visitor is sent to /auth, never told whether the id exists.
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  // null for a malformed, unknown or someone else's list: all the same 404.
  const data = await getListPage(id, page, find, await getLocale());
  if (!data) notFound();

  const { list, items, total, pageSize } = data;
  const target = { page: "list", id: list.id } as const;
  const pages = Math.ceil(total / pageSize);
  if (items.length === 0 && total > 0) redirect(await localized(libraryHref(target, find, pages)));
  // Only a search that found nothing has to ask whether the list itself is empty.
  const isEmpty = total === 0 && (!isFiltered(find) || (await getListPage(id, 1))?.total === 0);

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex flex-col gap-4">
        <h1 dir="auto" className="break-words text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">{list.name}</h1>
        <ListHeaderActions listId={list.id} name={list.name} />
        <ShareListControl listId={list.id} name={list.name} token={list.shareToken} />
      </div>
      {isEmpty ? (
        <p className="py-16 text-center text-ink/60">{(await getTranslations("lists.list"))("empty")}</p>
      ) : (
        <>
          <LibraryToolbar target={target} find={find} matches={total} />
          {/* In title order the grid must not store the names it shows: they are that order's keys. */}
          {total > 0 && <ListItemsGrid listId={list.id} items={items} titleOrder={find.sort === "title"} />}
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default ListView;
