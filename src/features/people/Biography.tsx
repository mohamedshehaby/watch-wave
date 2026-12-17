"use client";
import React, { useId, useState } from "react";
import { useTranslations } from "next-intl";

const DEFAULT_LIMIT = 600;

function Biography({ text, limit = DEFAULT_LIMIT }: { text: string; limit?: number }) {
  const [expanded, setExpanded] = useState(false);
  const textId = useId();
  const t = useTranslations("common.biography");

  if (!text.trim()) {
    return <p className="text-sm text-ink/60">{t("empty")}</p>;
  }

  const needsToggle = text.length > limit;
  // A cut through an emoji leaves half a surrogate pair, which the server and the browser render differently.
  const cut = text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
  const shown = expanded || !needsToggle ? text : `${cut}…`;

  return (
    <div className="flex flex-col gap-2">
      <p id={textId} dir="auto" className="whitespace-pre-line wrap-anywhere text-sm leading-relaxed text-ink/80 lg:text-base">{shown}</p>
      {needsToggle && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={textId}
          className="self-start text-sm text-ink/60 underline-offset-4 transition-colors hover:text-ink/90 hover:underline"
        >
          {expanded ? t("showLess") : t("readMore")}
        </button>
      )}
    </div>
  );
}

export default Biography;
