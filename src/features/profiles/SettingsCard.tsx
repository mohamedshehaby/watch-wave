import React from "react";
import { cn } from "@/lib/utils";

// Plain markup, no hooks: the account page's server and client sections share it.

/** One section of the account page: a bordered card labelled by its `<h2>`, whose id is the menu's anchor. */
export function SettingsCard({
  id,
  title,
  description,
  danger = false,
  titleClassName,
  children,
}: {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  danger?: boolean;
  /** `sr-only` for a card whose content names itself (the profile card). */
  titleClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "relative flex flex-col gap-5 rounded-2xl border bg-ink/[0.03] p-4 sm:p-6",
        danger ? "border-danger/50" : "border-ink/10",
      )}
    >
      <div className={cn("flex flex-col gap-1", titleClassName === "sr-only" && "contents")}>
        <h2 className={cn("scroll-mt-28 text-xl font-semibold", titleClassName)} id={id}>
          {title}
        </h2>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A card's last row: secondary actions first, the primary one at the end. */
export function SettingsFooter({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/10 pt-4">{children}</div>;
}

/** A title and description on the start side, its action on the end side; stacked on narrow screens. */
export function SettingsRow({
  title,
  description,
  icon,
  action,
}: {
  title: React.ReactNode;
  description: React.ReactNode;
  icon?: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink/[0.06] text-lg text-ink/70"
          >
            {icon}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-sm text-muted">{description}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-3 sm:justify-end">{action}</div>
    </div>
  );
}
