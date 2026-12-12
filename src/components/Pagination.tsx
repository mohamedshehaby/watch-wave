"use client";
import { Pagination as HeroUiPagination } from "@heroui/react";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** v2 defaults of `usePagination`, which HeroUI v3 no longer ships. */
const SIBLINGS = 1;
const BOUNDARIES = 1;
const DOTS_JUMP = 5;
const DOTS = "dots";

const ITEM_CLASSES =
  "size-9 min-w-9 rounded-[12px] px-0 text-sm font-normal shadow-xs md:size-9";
const INACTIVE_ITEM_CLASSES =
  "bg-surface-secondary hover:bg-default active:bg-default-strong";
/* v2 stacked a red "cursor" over the plain item, so both shadows show. */
const ACTIVE_ITEM_CLASSES =
  "bg-accent text-accent-foreground subpixel-antialiased shadow-[0_4px_6px_-1px_rgba(229,9,20,0.4),0_2px_4px_-2px_rgba(229,9,20,0.4),0_1px_2px_0_rgba(0,0,0,0.05)] hover:bg-accent";
const NAV_ITEM_CLASSES = "w-9 gap-0";

function range(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

/** Page-number list NextUI v2 produced for siblings=1, boundaries=1. */
function buildPages(total: number, page: number): (number | typeof DOTS)[] {
  const totalPageNumbers = SIBLINGS * 2 + 5;
  if (totalPageNumbers >= total) return range(1, total);

  const leftSibling = Math.max(page - SIBLINGS, BOUNDARIES);
  const rightSibling = Math.min(page + SIBLINGS, total - BOUNDARIES);
  const showLeftDots = leftSibling > BOUNDARIES + 2;
  const showRightDots = rightSibling < total - (BOUNDARIES + 2);
  const itemCount = SIBLINGS * 2 + BOUNDARIES + 2;

  if (!showLeftDots && showRightDots) {
    return [
      ...range(1, itemCount),
      DOTS,
      ...range(total - BOUNDARIES + 1, total),
    ];
  }

  if (showLeftDots && !showRightDots) {
    return [
      ...range(1, BOUNDARIES),
      DOTS,
      ...range(total - itemCount + 1, total),
    ];
  }

  return [
    ...range(1, BOUNDARIES),
    DOTS,
    ...range(leftSibling, rightSibling),
    DOTS,
    ...range(total - BOUNDARIES + 1, total),
  ];
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      height="1em"
      role="presentation"
      viewBox="0 0 24 24"
      width="1em"
    >
      <path
        d="M15.5 19l-7-7 7-7"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="1em"
      shapeRendering="geometricPrecision"
      viewBox="0 0 24 24"
      width="1em"
    >
      <circle cx="12" cy="12" fill="currentColor" r="1" />
      <circle cx="19" cy="12" fill="currentColor" r="1" />
      <circle cx="5" cy="12" fill="currentColor" r="1" />
    </svg>
  );
}

function Pagination({ total }: { total: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("common.pagination");

  // --- A: discovery — query preservation ---
  // The active page is derived from the URL rather than held in useState, so a
  // filter change that rewrites `?page=` (DiscoverFilters resets it to 1) is
  // reflected here immediately. The next URL is rebuilt with URLSearchParams
  // instead of a string replace, which used to miss `page=` when it was the
  // first query param and push `?page=2&page=3`.
  const rawPage = Number(searchParams.get("page"));
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const totalPages = total >= 500 ? 500 : total;

  const goToPage = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(page));
    router.push(`?${params.toString()}`, { scroll: true });
  };
  // --- end A ---

  // v2 was configured with `loop`, so the controls wrap around.
  const previousPage = currentPage <= 1 ? totalPages : currentPage - 1;
  const nextPage = currentPage >= totalPages ? 1 : currentPage + 1;

  return (
    <div className="w-full flex items-center  justify-center">
      <div className="overflow-x-auto scrollbar-none">
        <HeroUiPagination
          aria-label={t("label")}
          className="w-auto flex-row items-center justify-center gap-0"
        >
          <HeroUiPagination.Content className="gap-1 self-center">
            <HeroUiPagination.Item>
              <HeroUiPagination.Previous
                aria-label={t("previous")}
                className={cn(
                  ITEM_CLASSES,
                  INACTIVE_ITEM_CLASSES,
                  NAV_ITEM_CLASSES,
                )}
                onPress={() => goToPage(previousPage)}
              >
                <ChevronIcon className="rtl:rotate-180" />
              </HeroUiPagination.Previous>
            </HeroUiPagination.Item>

            {buildPages(totalPages, currentPage).map((page, index) =>
              page === DOTS ? (
                <HeroUiPagination.Item key={`dots-${index}`}>
                  <HeroUiPagination.Link
                    aria-label={t("dots")}
                    className={cn(ITEM_CLASSES, INACTIVE_ITEM_CLASSES)}
                    onPress={() =>
                      goToPage(
                        index === 1
                          ? Math.max(1, currentPage - DOTS_JUMP)
                          : Math.min(totalPages, currentPage + DOTS_JUMP),
                      )
                    }
                  >
                    <DotsIcon />
                  </HeroUiPagination.Link>
                </HeroUiPagination.Item>
              ) : (
                <HeroUiPagination.Item key={page}>
                  <HeroUiPagination.Link
                    aria-label={
                      page === currentPage
                        ? t("activePage", { page })
                        : t("page", { page })
                    }
                    className={cn(
                      ITEM_CLASSES,
                      page === currentPage
                        ? ACTIVE_ITEM_CLASSES
                        : INACTIVE_ITEM_CLASSES,
                    )}
                    isActive={page === currentPage}
                    onPress={() => goToPage(page)}
                  >
                    {page}
                  </HeroUiPagination.Link>
                </HeroUiPagination.Item>
              ),
            )}

            <HeroUiPagination.Item>
              <HeroUiPagination.Next
                aria-label={t("next")}
                className={cn(
                  ITEM_CLASSES,
                  INACTIVE_ITEM_CLASSES,
                  NAV_ITEM_CLASSES,
                )}
                onPress={() => goToPage(nextPage)}
              >
                <ChevronIcon className="rotate-180 rtl:rotate-0" />
              </HeroUiPagination.Next>
            </HeroUiPagination.Item>
          </HeroUiPagination.Content>
        </HeroUiPagination>
      </div>
    </div>
  );
}

export default Pagination;
