import React from "react";
import { notFound, redirect } from "next/navigation";
import Container from "@/components/Container";
import Pagination from "@/components/Pagination";
import { paths } from "@/app/paths";
import ListHeaderActions from "@/features/lists/ListHeaderActions";
import ListItemsGrid from "@/features/lists/ListItemsGrid";
import ShareListControl from "@/features/lists/ShareListControl";
import { getListPage } from "@/lib/actions/customLists";
import { getCurrentUser } from "@/lib/queries/apiAuth";

async function ListView({ id, page }: { id: string; page: number }) {
  // Session first: a signed-out visitor is sent to /auth, never told whether the id exists.
  const user = await getCurrentUser();
  if (!user) redirect(paths.auth());

  // null for a malformed, unknown or someone else's list: all the same 404.
  const data = await getListPage(id, page);
  if (!data) notFound();

  const { list, items, total, pageSize } = data;
  const pages = Math.ceil(total / pageSize);
  if (items.length === 0 && total > 0) redirect(paths.list(list.id, pages));

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex flex-col gap-4">
        <h1 className="break-words text-3xl font-bold text-white drop-shadow-xl md:text-5xl">{list.name}</h1>
        <ListHeaderActions listId={list.id} name={list.name} />
        <ShareListControl listId={list.id} name={list.name} token={list.shareToken} />
      </div>
      {items.length === 0 ? (
        <p className="py-16 text-center text-white/60">
          This list is empty. Add titles from any movie or series page.
        </p>
      ) : (
        <>
          <ListItemsGrid listId={list.id} items={items} />
          {pages > 1 && <Pagination total={pages} />}
        </>
      )}
    </Container>
  );
}

export default ListView;
