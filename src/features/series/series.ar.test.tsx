import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "use-intl/core";
import { messages } from "@/i18n/messages";

const t = (locale: "en" | "ar") => createTranslator({ locale, messages: messages[locale], namespace: "series", timeZone: "UTC" });
const ar = t("ar");
const en = t("en");

describe("series messages", () => {
  it("counts seasons and episodes with every Arabic plural form, in Latin digits", () => {
    const counts = (seasons: number, episodes: number) => ar("facts.counts", { seasons, episodes });
    expect(counts(1, 1)).toBe("موسم واحد · حلقة واحدة");
    expect(counts(2, 2)).toBe("موسمان · حلقتان");
    expect(counts(3, 10)).toBe("3 مواسم · 10 حلقات");
    expect(counts(22, 992)).toBe("22 موسمًا · 992 حلقة");
    expect(counts(100, 1234)).toBe("100 موسم · 1234 حلقة");
    expect(ar("season.episodeCount", { count: 0 })).toBe("لا حلقات");
  });

  it("keeps English numbers ungrouped, as the UI always printed them", () => {
    expect(en("facts.counts", { seasons: 22, episodes: 1234 })).toBe("22 seasons · 1234 episodes");
    expect(en("season.episodeCount", { count: 1 })).toBe("1 episode");
    expect(en("meta.episodeTitle", { show: "Show", season: 1, episode: 5, name: "Name" })).toBe("Show — S1E5 Name");
    expect(en("continueWatching.next", { season: 1, episode: 5 })).toBe("S1 · E5");
  });

  it("renders the labels a signed-in viewer sees in Arabic", () => {
    // The same form /upcoming uses, so one episode reads the same on both pages.
    expect(ar("continueWatching.next", { season: 2, episode: 5 })).toBe("الموسم 2 · الحلقة 5");
    expect(ar("continueWatching.newEpisode")).toBe("حلقة جديدة");
    expect(ar("client.toggle.card", { number: 3 })).toBe("وضع علامة «تمّت المشاهدة» على الحلقة 3");
    expect(ar("client.progress.episodesWatched", { watched: 23, total: 62 })).toBe("الحلقات التي شاهدتَها: 23 من 62");
    // The arrows point the way the links sit in a right-to-left row: previous at the right.
    expect(ar("episode.previous", { number: 2 })).toBe("→ الحلقة 2");
    expect(ar("episode.next", { number: 4 })).toBe("الحلقة 4 ←");
  });

  it("isolates a network's Latin name inside the Arabic heading", () => {
    const html = renderToStaticMarkup(<>{ar.rich("network.heading", { name: "HBO (US)", bdi: (chunks) => <bdi>{chunks}</bdi> })}</>);
    expect(html).toBe("مسلسلات <bdi>HBO (US)</bdi>");
    expect(renderToStaticMarkup(<>{en.rich("network.heading", { name: "HBO", bdi: (chunks) => <bdi>{chunks}</bdi> })}</>)).toBe("<bdi>HBO</bdi> Series");
  });
});
