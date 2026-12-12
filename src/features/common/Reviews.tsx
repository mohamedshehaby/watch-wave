import { useLocale, useTranslations } from "next-intl";
import React from "react";
import Image from "next/image";
import Heading from "@/components/Heading";
import Biography from "@/features/people/Biography";
import RatingBadge from "@/features/common/RatingBadge";
import { profileUrl } from "@/lib/tmdb/images";
import { formatDate, initials } from "@/lib/utils";
import type { Review } from "@/lib/types";

const REVIEW_LIMIT = 5;
const REVIEW_CONTENT_LIMIT = 500;

/** avatarPath is either null, a TMDB-relative path, or (after reviews.ts's mapping) an absolute URL — decide which here, at the point that builds an <img src>. */
function reviewAvatarSrc(avatarPath: string | null): string | null {
  if (!avatarPath) return null;
  return avatarPath.startsWith("http") ? avatarPath : profileUrl(avatarPath, "w185");
}

function ReviewCard({ review }: { review: Review }) {
  const src = reviewAvatarSrc(review.avatarPath);
  const locale = useLocale();
  const date = formatDate(review.createdAt, locale);

  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-surface-secondary/40 p-4">
      <div className="flex items-center gap-3">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-secondary">
          {src ? (
            <Image fill sizes="40px" alt={review.author} className="object-cover" src={src} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-ink-a50">
              {initials(review.author)}
            </span>
          )}
        </div>
        <div className="flex flex-col">
          <span dir="auto" className="text-sm font-medium text-ink/90">{review.author}</span>
          {date && <span className="text-xs text-ink-a50">{date}</span>}
        </div>
        <RatingBadge rating={review.rating} />
      </div>
      <Biography text={review.content} limit={REVIEW_CONTENT_LIMIT} />
    </div>
  );
}

function Reviews({ reviews }: { reviews: Review[] }) {
  const t = useTranslations("details.reviews");
  if (reviews.length === 0) return null;
  const visible = reviews.slice(0, REVIEW_LIMIT);

  return (
    <section className="flex flex-col gap-4">
      <Heading as="h2">{t("heading")}</Heading>
      <ul className="flex flex-col gap-4">
        {visible.map((review) => (
          <li key={review.id}>
            <ReviewCard review={review} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default Reviews;
