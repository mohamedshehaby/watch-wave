import { readdirSync } from "node:fs";
import path from "node:path";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vitest";
import { getTranslations } from "next-intl/server";
import { clientMessages, messages } from "./messages";
import { routing } from "./routing";

type Tree = { [key: string]: string | Tree };

/** "nav.lists.popular" -> message, for every leaf. */
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const id = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[id] = value;
    else Object.assign(out, flatten(value, id));
  }
  return out;
}

/** Whether a plural's `#` appears anywhere in these elements. */
function hasPound(elements: MessageFormatElement[]): boolean {
  return elements.some((el) => {
    if (el.type === TYPE.pound) return true;
    if (el.type === TYPE.plural || el.type === TYPE.select) return Object.values(el.options).some((o) => hasPound(o.value));
    return el.type === TYPE.tag && hasPound(el.children);
  });
}

/** Argument names a message takes, and the plural forms of each plural in it. */
function inspect(elements: MessageFormatElement[], args: string[] = [], plurals: string[][] = []) {
  for (const el of elements) {
    if (el.type === TYPE.literal || el.type === TYPE.pound) continue;
    if (!args.includes(el.value)) args.push(el.value);
    if (el.type === TYPE.plural || el.type === TYPE.select) {
      if (el.type === TYPE.plural && !el.pluralType?.startsWith("ordinal")) plurals.push(Object.keys(el.options));
      for (const option of Object.values(el.options)) inspect(option.value, args, plurals);
    }
    if (el.type === TYPE.tag) inspect(el.children, args, plurals);
  }
  return { args: [...args].sort(), plurals };
}

const ARABIC_FORMS = ["zero", "one", "two", "few", "many", "other"];
const flat = Object.fromEntries(routing.locales.map((locale) => [locale, flatten(messages[locale] as Tree)]));

describe("messages", () => {
  it("loads every namespace file of every locale", () => {
    for (const locale of routing.locales) {
      const files = readdirSync(path.join(process.cwd(), "messages", locale)).map((f) => f.replace(/\.json$/, ""));
      expect(files.sort()).toEqual(Object.keys(messages[locale]).sort());
    }
  });

  it("has the same keys in English and Arabic", () => {
    expect(Object.keys(flat.ar).sort()).toEqual(Object.keys(flat.en).sort());
  });

  it("has no empty message", () => {
    for (const locale of routing.locales) {
      for (const [key, message] of Object.entries(flat[locale])) expect(message.trim(), `${locale}:${key}`).not.toBe("");
    }
  });

  it("is valid ICU, with the same arguments in both languages", () => {
    for (const [key, english] of Object.entries(flat.en)) {
      const arabic = flat.ar[key];
      if (arabic === undefined) continue; // reported by the key test
      const en = inspect(parse(english));
      const ar = inspect(parse(arabic));
      expect(ar.args, `arguments of ${key}`).toEqual(en.args);
    }
  });

  it("gives every Arabic plural all six forms", () => {
    for (const [key, arabic] of Object.entries(flat.ar)) {
      for (const forms of inspect(parse(arabic)).plurals) {
        const named = forms.filter((form) => !form.startsWith("="));
        expect(named.sort(), `plural forms of ar:${key}`).toEqual([...ARABIC_FORMS].sort());
      }
    }
  });

  // `#` is formatted with the locale's default digits, which older ICU makes Arabic-Indic for `ar`:
  // the server and an old browser would then disagree (React #418). Pass the number as an argument.
  it("has no bare # in an Arabic plural", () => {
    expect(hasPound(parse("{count, plural, zero {لا شيء} one {#} two {#} few {#} many {#} other {#}}"))).toBe(true);
    expect(hasPound(parse("{count, plural, zero {لا شيء} one {واحد} two {اثنان} few {{n}} many {{n}} other {{n}}}"))).toBe(false);
    for (const [key, arabic] of Object.entries(flat.ar)) {
      expect(hasPound(parse(arabic)), `ar:${key} uses #; pass the formatted number as an argument`).toBe(false);
    }
  });

  it("actually translated the shared chrome (no English left in Arabic)", () => {
    for (const [key, arabic] of Object.entries(flat.ar)) {
      if (!key.startsWith("common.")) continue;
      expect(arabic, `ar:${key}`).toMatch(/[؀-ۿ]/);
    }
  });

  it("sends the browser only `common` and each namespace's `client` section", () => {
    const all = { common: { a: "1" }, shared: { b: "2" }, library: { client: { c: "3" }, page: { d: "4" } }, stats: { e: "5" } };
    expect(clientMessages(all)).toEqual({ common: { a: "1" }, library: { client: { c: "3" } } });
    for (const locale of routing.locales) {
      const sent = clientMessages(messages[locale]) as Tree;
      expect(sent.common).toBe(messages[locale].common);
      expect(sent).not.toHaveProperty("shared");
    }
  });

  it("lets a unit test read another locale through the mocked getTranslations", async () => {
    const ar = await getTranslations({ locale: "ar", namespace: "common.actions" });
    const en = await getTranslations("common.actions");
    expect(ar("tryAgain")).toBe(messages.ar.common.actions.tryAgain);
    expect(en("tryAgain")).toBe("Try again");
  });
});
