---
name: svelte-code-writer
# prettier-ignore
description: "Svelte code writing and validation workflow. Use when creating, editing, reviewing, or debugging .svelte, .svelte.ts, or .svelte.js files."
metadata:
  last_updated: "2026-05-14"
  verified_against: "Svelte 5 official skills and current local skill refresh"
---

<!-- Inspired by the official Svelte AI `svelte-code-writer` skill: https://svelte.dev/docs/ai/skills -->

# Svelte Code Writer

Use this workflow when creating, editing, reviewing, or debugging Svelte files.

## Workflow

1. Load `svelte-core-bestpractices` for baseline Svelte 5 rules.
2. Load deeper local skills as needed: `svelte-runes`, `svelte-styling`, `svelte-components`, or `sveltekit-structure`.
3. Check relevant official docs when syntax or behavior is uncertain.
4. Validate changed Svelte files before finalizing.

## Validation (MUST run before finishing any change)

Before marking a milestone complete or committing, validate the whole project:

```bash
bun run check
```

This runs `svelte-check`, which catches Svelte syntax errors, invalid runes,
TypeScript type errors, and wrong component props (e.g. passing a prop a
shadcn/bits-ui component does not accept). Fix every error it reports before
moving on.

For a quick per-file check (lightweight, runes-aware), you can also use:

```bash
bunx @sveltejs/mcp svelte-autofixer ./src/lib/Component.svelte
```

## Svelte Docs Helper (when syntax is uncertain)

Fetch relevant documentation sections:

```bash
bunx @sveltejs/mcp get-documentation "$state,$derived,$effect"
```

## Notes

- Prefer checking docs for exact syntax over guessing.
- Escape `$` when passing inline rune code through a shell.
- Run `bun run check` after every change you make; do not commit or move to the
  next milestone while svelte-check reports errors.
- **Last verified:** 2026-05-14
