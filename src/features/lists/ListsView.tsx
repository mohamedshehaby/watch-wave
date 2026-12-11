import React from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import { Chip } from "@heroui/react";
import Container from "@/components/Container";
import { paths } from "@/app/paths";
import NewListForm from "@/features/lists/NewListForm";
import { getLists } from "@/lib/actions/customLists";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { posterUrl } from "@/lib/tmdb/images";

async function ListsView() {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const lists = await getLists();

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <h1 className="text-3xl font-bold text-white drop-shadow-xl md:text-5xl">Your lists</h1>
      <NewListForm className="max-w-md" />
      {lists.length === 0 ? (
        <p className="py-16 text-center text-white/60">
          No lists yet. Create one above, or from any movie or series page.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {lists.map((list) => (
            <Link
              key={list.id}
              href={paths.list(list.id)}
              className="group flex flex-col gap-2 rounded-[14px] bg-surface p-2 transition-opacity hover:opacity-80"
            >
              {/* 2x2 collage of the newest posters; empty cells keep the shape. */}
              <div aria-hidden="true" className="grid aspect-[2/3] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-[10px] bg-black/40">
                {[0, 1, 2, 3].map((i) => {
                  const src = posterUrl(list.posters[i], "w342");
                  return src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} alt="" src={src} className="size-full object-cover" />
                  ) : (
                    <div key={i} className="bg-white/5" />
                  );
                })}
              </div>
              <span className="truncate font-semibold text-white">{list.name}</span>
              <span className="text-sm text-muted">
                {list.itemCount} {list.itemCount === 1 ? "title" : "titles"}
              </span>
              {list.shared && (
                <Chip className="self-start" size="sm" variant="secondary">
                  Shared
                </Chip>
              )}
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}

export default ListsView;
