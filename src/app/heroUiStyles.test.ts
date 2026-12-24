import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// globals.css imports HeroUI's component styles one file at a time, so a component whose file is missing renders
// unstyled and nothing else fails. This works out the files the app needs from its `@heroui/react` imports: each
// imported name -> its module in @heroui/react -> every HeroUI module that one imports (Modal renders CloseButton,
// Toast renders Button and Spinner) -> the `*Variants` those modules take from @heroui/styles -> the css file.
const ROOT = process.cwd();
const REACT = path.join(ROOT, "node_modules/@heroui/react/dist");
const STYLES = path.join(ROOT, "node_modules/@heroui/styles/dist");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) walk(file, out);
    else out.push(file);
  }
  return out;
}

const names = (list: string) =>
  list
    .split(",")
    .map((part) => part.trim().replace(/^type\s+/, ""))
    .filter(Boolean);

/** Every name a non-test file under src/ imports from "@heroui/react". */
function importedNames(): Set<string> {
  const found = new Set<string>();
  for (const file of walk(path.join(ROOT, "src"))) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    for (const match of Array.from(readFileSync(file, "utf8").matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"@heroui\/react"/g))) {
      for (const name of names(match[1])) found.add(name.split(/\s+as\s+/)[0]);
    }
  }
  return found;
}

/** The component css files (without ".css") those names need. */
function neededStyles(imported: Set<string>): Set<string> {
  const moduleOf = new Map<string, string>();
  for (const match of Array.from(readFileSync(path.join(REACT, "index.js"), "utf8").matchAll(/export \{([^}]*)\} from '(\.[^']+)'/g))) {
    for (const name of names(match[1])) moduleOf.set(name.split(/\s+as\s+/).pop()!, match[2]);
  }
  const fileOf = new Map<string, string>();
  for (const match of Array.from(readFileSync(path.join(STYLES, "index.js"), "utf8").matchAll(/export \{ (\w+) \} from '\.\/components\/([^/]+)\//g))) {
    fileOf.set(match[1], match[2]);
  }

  const seen = new Set<string>();
  const needed = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    for (const match of Array.from(text.matchAll(/(?:import|export)\s*(?:\{([^}]*)\}\s*from\s*)?'([^']+)'/g))) {
      if (match[2] === "@heroui/styles") {
        for (const name of names(match[1] ?? "")) {
          const style = fileOf.get(name.split(/\s+as\s+/)[0]);
          if (style) needed.add(style);
        }
      } else if (match[2].startsWith(".")) visit(path.join(path.dirname(file), match[2]));
    }
  };
  for (const name of Array.from(imported)) {
    const entry = moduleOf.get(name);
    if (entry) visit(path.join(REACT, entry));
  }
  return needed;
}

const styleImports = (file: string, pattern: RegExp) =>
  Array.from(readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(pattern), (match) => match[1]);

describe("HeroUI component styles in globals.css", () => {
  const imported = styleImports(path.join(ROOT, "src/app/globals.css"), /@import "@heroui\/styles\/components\/([a-z-]+)\.css" layer\(components\);/g);
  const needed = neededStyles(importedNames());

  it("finds the components the app uses (the scan itself still works)", () => {
    expect(needed.size).toBeGreaterThan(20);
    // Not imported by name anywhere in src/: reached only through Modal, Select and Dropdown.
    for (const style of ["button", "close-button", "list-box-item", "menu-item", "surface"]) expect(needed).toContain(style);
  });

  it("imports the style file of every HeroUI component the app renders", () => {
    expect(Array.from(needed).filter((style) => !imported.includes(style)).sort()).toEqual([]);
  });

  it("imports no style file the app no longer needs", () => {
    expect(imported.filter((style) => !needed.has(style)).sort()).toEqual([]);
  });

  it("keeps HeroUI's own order, which that package says matters", () => {
    const order = styleImports(path.join(STYLES, "components/index.css"), /@import "\.\/([a-z-]+)\.css";/g);
    expect(imported).toEqual(order.filter((style) => imported.includes(style)));
  });

  it("does not also import everything", () => {
    expect(styleImports(path.join(ROOT, "src/app/globals.css"), /@import "(@heroui\/styles(?:\/components(?:\/index\.css)?)?)"/g)).toEqual([]);
  });
});
