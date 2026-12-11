import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The browser gets `common` and every namespace's `client` section, nothing else (clientMessages in
// messages.ts). A `useTranslations("library.page")` in code that reaches the browser would compile,
// pass on the server and then render a missing-message error after hydration, so it is refused here.

const SRC = path.join(process.cwd(), "src");
const ALLOWED = /^(common|[A-Za-z]+\.client)(\.|$)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) walk(file, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(file);
  }
  return out;
}

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Calls of useTranslations in a file, as their literal namespace, or null when it is not a literal. */
export function namespacesUsed(source: string): (string | null)[] {
  const found: (string | null)[] = [];
  const call = /\buseTranslations\(\s*([^)]*)\)/g;
  for (let match = call.exec(source); match; match = call.exec(source)) {
    const literal = /^(["'`])([^"'`$]*)\1\s*$/.exec(match[1]);
    found.push(literal ? literal[2] : null);
  }
  return found;
}

describe("messages that reach the browser", () => {
  it("recognises the namespaces a call names", () => {
    expect(namespacesUsed('const t = useTranslations("common.toast"); useTranslations(\'lists.client.add\')')).toEqual(["common.toast", "lists.client.add"]);
    expect(namespacesUsed("useTranslations(); useTranslations(ns)")).toEqual([null, null]);
    expect(ALLOWED.test("common")).toBe(true);
    expect(ALLOWED.test("library.client.status")).toBe(true);
    expect(ALLOWED.test("library.page")).toBe(false);
    expect(ALLOWED.test("shared.lists")).toBe(false);
  });

  it("are the only ones a client-side file reads with useTranslations", () => {
    const files = walk(SRC);
    const sources: Record<string, string> = {};
    for (const file of files) sources[file] = readFileSync(file, "utf8");

    // Everything a "use client" file imports is in the browser bundle too.
    const inBrowser: Record<string, true> = {};
    const queue = files.filter((file) => /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(sources[file]));
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (inBrowser[file]) continue;
      inBrowser[file] = true;
      const imports = /^import (?!type\b)[^;]*?from\s+["']([^"']+)["']/gm;
      for (let match = imports.exec(sources[file]); match; match = imports.exec(sources[file])) {
        const target = resolve(file, match[1]);
        if (target && !inBrowser[target]) queue.push(target);
      }
    }

    const wrong: string[] = [];
    for (const file of Object.keys(inBrowser)) {
      for (const namespace of namespacesUsed(sources[file])) {
        if (namespace === null || !ALLOWED.test(namespace)) wrong.push(`${path.relative(SRC, file)}: useTranslations(${namespace === null ? "<not a literal>" : `"${namespace}"`})`);
      }
    }
    expect(wrong, "client code may only read `common` or `<namespace>.client`").toEqual([]);
    expect(Object.keys(inBrowser).length).toBeGreaterThan(50);
  });
});
