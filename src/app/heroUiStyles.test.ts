import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// globals.css imports HeroUI's component styles one file at a time, so a component whose file is missing renders
// unstyled and nothing else fails. This works out the files the app needs from its `@heroui/react` imports: each
// imported name -> its module in @heroui/react -> every HeroUI module that one imports (Modal renders CloseButton,
// Toast renders Button and Spinner) -> the `*Variants` those modules take from @heroui/styles -> the css file.
// A `*Variants` function the app takes itself, from either package (`buttonVariants` on a link), needs its file too.
// It reads names only from `import { … }` and `export { … } from`, in either quote style, skipping comments inside the
// braces. Any other way of reaching the two packages (`import * as`, `export *`, a subpath such as
// "@heroui/react/button", a dynamic import, an entry in the braces that is not a plain name, such as `"Kbd" as K`)
// hides what is used, so a file that has one fails the test by name instead of being skipped.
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
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, " ") // a comment is white space; gone before the split, because it can hold a comma
    .split(",")
    .map((part) => part.trim().replace(/^type\s+/, ""))
    .filter(Boolean);

/** Every quoted mention of the two packages (subpaths included), and the statements among them whose names can be read. */
const MENTION = /(["'])@heroui\/(?:react|styles)(?:\/[^"']*)?\1/g;
const NAMED = /(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*(["'])@heroui\/(?:react|styles)\2/g;

/** The names a source text takes from "@heroui/react" and "@heroui/styles", or null when it reaches them in a form this cannot analyse. */
function heroUiNames(text: string): string[] | null {
  const statements = Array.from(text.matchAll(NAMED));
  if ((text.match(MENTION) ?? []).length !== statements.length) return null;
  const taken = statements.flatMap((match) => names(match[1]).map((name) => name.split(/\s+as\s+/)[0]));
  return taken.every((name) => /^[\w$]+$/.test(name)) ? taken : null; // neededStyles drops what it does not know without a word
}

/** Every name a non-test source file under src/ takes from the two packages, and the files whose use of them cannot be read. */
function scan() {
  const found = new Set<string>();
  const unreadable: string[] = [];
  for (const file of walk(path.join(ROOT, "src"))) {
    if (!/\.[cm]?[jt]sx?$/.test(file) || /\.test\.[cm]?[jt]sx?$/.test(file)) continue; // tsconfig has allowJs
    const taken = heroUiNames(readFileSync(file, "utf8"));
    if (taken) for (const name of taken) found.add(name);
    else unreadable.push(path.relative(ROOT, file));
  }
  return { found, unreadable };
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
    const style = fileOf.get(name); // a `*Variants` function, which @heroui/react only passes on from @heroui/styles
    if (style) needed.add(style);
  }
  return needed;
}

const styleImports = (file: string, pattern: RegExp) =>
  Array.from(readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(pattern), (match) => match[1]);

describe("HeroUI component styles in globals.css", () => {
  const imported = styleImports(path.join(ROOT, "src/app/globals.css"), /@import "@heroui\/styles\/components\/([a-z-]+)\.css" layer\(components\);/g);
  const { found, unreadable } = scan();
  const needed = neededStyles(found);

  it("reads named imports and re-exports, in either quote style", () => {
    expect(heroUiNames('import { Button, type ButtonProps, Modal as Dialog } from "@heroui/react";')).toEqual(["Button", "ButtonProps", "Modal"]);
    expect(heroUiNames("import {\n  Chip,\n  Tabs,\n} from '@heroui/react'")).toEqual(["Chip", "Tabs"]);
    expect(heroUiNames("export { Switch as Toggle } from '@heroui/react';\nexport type { SwitchProps } from \"@heroui/react\";")).toEqual(["Switch", "SwitchProps"]);
    expect(heroUiNames("import { buttonVariants } from '@heroui/styles';")).toEqual(["buttonVariants"]);
    // Not an import: the package named in backticks in a comment, as AriaRouterProvider.tsx does.
    expect(heroUiNames("// `@heroui/react` gets the router here\nconst x = 1;")).toEqual([]);
  });

  it("reads the names around a comment inside the braces", () => {
    expect(heroUiNames('import {\n  // keyboard hint\n  Kbd,\n} from "@heroui/react";')).toEqual(["Kbd"]);
    // The comma and the " as " are the comment's: split first and Kbd is lost.
    expect(heroUiNames('import {\n  Button, // save, cancel as one\n  Kbd,\n} from "@heroui/react";')).toEqual(["Button", "Kbd"]);
    expect(heroUiNames("export { /* a */ Switch, type /* b */ SwitchProps as Props } from '@heroui/react';")).toEqual(["Switch", "SwitchProps"]);
    // A comment is white space to the language, so these are two names, not the one name "ButtonasSave".
    expect(heroUiNames('import { Button/* c */as/* d */Save, Kbd } from "@heroui/react";')).toEqual(["Button", "Kbd"]);
  });

  it("counts a `*Variants` function the app takes itself as its component, whichever package it comes from", () => {
    // YourDataSection.tsx styles a link with buttonVariants and imports no Button.
    expect(Array.from(neededStyles(new Set(["buttonVariants", "kbdVariants", "ButtonProps", "cn"]))).sort()).toEqual(["button", "kbd"]);
  });

  it.each([
    "import * as HeroUI from '@heroui/react';",
    'import * as HeroUI from "@heroui/react";',
    "export * from '@heroui/react';",
    'export * as HeroUI from "@heroui/react";',
    'import { Button } from "@heroui/react/button";',
    'const HeroUI = await import("@heroui/react");',
    'import { Chip } from "@heroui/react";\nimport * as HeroUI from "@heroui/react";',
    'import * as styles from "@heroui/styles";',
    'import "@heroui/styles/components/button.css";',
    // Valid since ES2022 and accepted by TypeScript 5.9: it takes Kbd under a name this cannot read.
    'import { "Kbd" as K } from "@heroui/react";',
  ])("refuses a form that hides which components are used: %s", (source) => {
    expect(heroUiNames(source)).toBeNull();
  });

  it("can read every HeroUI import under src/ (a file listed here must import what it uses by name)", () => {
    expect(unreadable).toEqual([]);
  });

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
