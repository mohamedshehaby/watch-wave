import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// zod 4 is about 380 KB (89 KB gzipped) once anything imports `z`: the namespace keeps every locale pack
// alive. It used to ride into the browser on 24 routes through three constants and one two-field form.
// Validation with it belongs on the server; code that reaches the browser takes constants from a zod-free
// module (customListLimits.ts, authCodes.ts, preferences.ts, libraryImport.ts, libraryFind.ts).

const SRC = path.join(process.cwd(), "src");
const BANNED = /^(zod|@hookform\/resolvers)(\/|$)/;
const USE = (directive: string) => new RegExp(`^\\s*(\\/\\/[^\\n]*\\n|\\/\\*[\\s\\S]*?\\*\\/\\s*)*["']use ${directive}["']`);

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
  return [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find(existsSync) ?? null;
}

/** Every module a file pulls in at runtime: imports and re-exports, never `import type`. */
export function runtimeImports(source: string): string[] {
  const found: string[] = [];
  const statement = /^(?:import|export) (?!type\b)[^;]*?from\s+["']([^"']+)["']|^import\s+["']([^"']+)["']/gm;
  for (let match = statement.exec(source); match; match = statement.exec(source)) found.push(match[1] ?? match[2]);
  return found;
}

describe("what reaches the browser", () => {
  it("reads imports and re-exports, and skips type-only ones", () => {
    const source = [
      'import { z } from "zod";',
      'import type { A } from "./types";',
      'export * from "@/lib/limits";',
      'export { b } from "./b";',
      'import {\n  c,\n} from "./c";',
      'import "./side-effect";',
    ].join("\n");
    expect(runtimeImports(source)).toEqual(["zod", "@/lib/limits", "./b", "./c", "./side-effect"]);
    expect(BANNED.test("zod")).toBe(true);
    expect(BANNED.test("zod/mini")).toBe(true);
    expect(BANNED.test("@hookform/resolvers/zod")).toBe(true);
    expect(BANNED.test("zodiac")).toBe(false);
  });

  it("never includes zod: no file a client component imports, directly or through others, imports it", () => {
    const files = walk(SRC);
    const sources: Record<string, string> = {};
    for (const file of files) sources[file] = readFileSync(file, "utf8");

    // From every "use client" file, following imports; a "use server" file stays on the server (the browser
    // gets a reference to its actions, not its code).
    const via: Record<string, string | null> = {};
    const queue: [string, string | null][] = files.filter((file) => USE("client").test(sources[file])).map((file) => [file, null]);
    const wrong: string[] = [];
    while (queue.length > 0) {
      const [file, from] = queue.pop()!;
      if (file in via || USE("server").test(sources[file])) continue;
      via[file] = from;
      for (const spec of runtimeImports(sources[file])) {
        if (BANNED.test(spec)) {
          const chain = [file];
          for (let parent = via[file]; parent; parent = via[parent]) chain.push(parent);
          wrong.push(`${spec} <- ${chain.map((f) => path.relative(SRC, f)).join(" <- ")}`);
        }
        const target = resolve(file, spec);
        if (target && !(target in via)) queue.push([target, file]);
      }
    }
    expect(wrong, "import the constant from a zod-free module, or move the schema to a server-only file").toEqual([]);
    expect(Object.keys(via).length).toBeGreaterThan(50);
  });
});
