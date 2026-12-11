import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { messages } from "./messages";

// The translation packages run in parallel on one branch. This proves their file sets are disjoint:
// the manifest maps every file under src/ and every namespace to exactly one owner.
type Owner = { name: string; namespaces: string[]; paths: string[] };
const ROOT = process.cwd();
const manifest = JSON.parse(
  readFileSync(path.join(ROOT, "docs/superpowers/specs/2026-12-11-i18n-packages.json"), "utf8"),
) as { foundation: Owner; packages: (Owner & { id: number; harness: string[] })[] };
const owners: Owner[] = [manifest.foundation, ...manifest.packages];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) walk(file, out);
    else out.push(path.relative(ROOT, file));
  }
  return out;
}

/** The owners whose longest matching entry is the longest of all. One name means one owner. */
function ownersOf(file: string): string[] {
  let best = 0;
  let found: string[] = [];
  for (const owner of owners) {
    for (const entry of owner.paths) {
      const matches = entry.endsWith("/") ? file.startsWith(entry) : file === entry;
      if (!matches || entry.length < best) continue;
      if (entry.length > best) found = [];
      best = entry.length;
      found.push(owner.name);
    }
  }
  return found;
}

describe("translation packages", () => {
  it("list paths that exist, and no path twice", () => {
    const seen: Record<string, string> = {};
    for (const owner of owners) {
      for (const entry of owner.paths) {
        expect(existsSync(path.join(ROOT, entry)), `${owner.name}: ${entry} does not exist`).toBe(true);
        expect(seen[entry], `${entry} is listed by ${seen[entry]} and ${owner.name}`).toBeUndefined();
        seen[entry] = owner.name;
      }
    }
  });

  it("give every file under src/ exactly one owner", () => {
    const shared = walk(path.join(ROOT, "src")).filter((file) => ownersOf(file).length !== 1);
    expect(shared).toEqual([]);
  });

  it("give every namespace exactly one owner", () => {
    const owned = owners.flatMap((owner) => owner.namespaces);
    expect([...owned].sort()).toEqual(Object.keys(messages.en).sort());
    expect(owned.length).toBe(new Set(owned).size);
  });

  it("name the harness files that exist", () => {
    for (const pkg of manifest.packages) {
      for (const entry of pkg.harness) {
        const file = entry.split(" ")[0];
        expect(existsSync(path.join(ROOT, "scripts/visual", file)), `${pkg.name}: ${file}`).toBe(true);
      }
    }
  });
});
