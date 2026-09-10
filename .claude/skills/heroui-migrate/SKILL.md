---
name: heroui-migrate
description: Migrate one watch-wave component from NextUI v2 to HeroUI v3 while preserving the app's dark-only Netflix-red theme. Usage: /heroui-migrate <path/to/Component.tsx>
disable-model-invocation: true
---

Migrate `$ARGUMENTS` from `@nextui-org/react` to `@heroui/react`.

Before editing:
1. Load the `heroui-migration` skill and, for each component used in the file, the `heroui-react` skill or `mcp__heroui-react__get_component_docs`. Do not write HeroUI v3 API from memory.
2. Read the file and list every NextUI import it uses.

Rules for this repo:
- Keep primary color `#e50914` and the dark-only theme. Do not introduce a light theme.
- Keep internal links built with `paths.*()` from `src/app/paths.ts`.
- HeroUI v3 needs Tailwind v4. If the repo is still on Tailwind 3, stop and say so before editing; the migration must start with the Tailwind + `@heroui/styles` setup, not with a component.
- Prefer compound components (`Card.Header`, `Card.Content`) per v3 docs.
- Do not change data fetching or props contracts of the component.

After editing, run `/verify`. Report which NextUI props had no v3 equivalent and what you did instead.
