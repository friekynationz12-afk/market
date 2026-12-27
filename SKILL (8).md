---
name: toolbox
description: The command-line tools installed in the app sandbox — fast search (rg, fd), JSON (jq), reading a user's uploaded PDF/DOCX/XLSX (markitdown), and running Python (uv). Load this when you need to search across the codebase, read a document the user attached, or run a script — instead of hand-rolling a grep loop or a throwaway parser.
---

# The toolbox

These are installed in the sandbox you work in. They are for **your own work on
the app** — searching the code, refactoring it, reading something the user
uploaded. They are never a dependency of the app: the app is a static web build
that runs in a browser, and none of these exist there. `.goosehints` is the
authority; this skill never overrides it.

## Searching the code

| command | what it does |
|---|---|
| `rg <pattern> [path]` | search file contents, gitignore-aware |
| `fd <pattern>` | find files by name or extension |
| `jq '<filter>' <file>` | read or reshape JSON |

Prefer `rg` over `grep -r`: it skips `node_modules`, `.git` and build output by
default, and prints `file:line:text` that is easy to act on. Typical calls:

```sh
rg "ahandle.db" src/routes          # where the data layer is used
rg -n -C2 "toggleFavorite" src      # with two lines of context
fd -e ts -e js src                  # source files, by extension
jq '.dependencies' package.json     # what the app depends on
```

## Reading what the user uploaded

`markitdown <file>` converts a document to Markdown: PDF, DOCX, XLSX, HTML and
CSV. Read the output, then build from it.

```sh
markitdown __assets/chat/price-list.pdf
```

Uploads land under `__assets/chat/`, which the platform clears after a few
days — if the app should keep the file, copy it into `__assets/public/` or
`__assets/private/`.
Images do not need this: use `read_image` to look at one, and
`ah_manipulate_image` to resize or convert it. A scanned PDF has no text layer,
so an empty result means "a picture of a page", not a broken file.

## Running Python

There is **no system pip**. `uv` gives you a throwaway environment instead:

```sh
uvx ruff check src                 # run a tool without installing it
uv run --with pillow script.py     # run a script with one dependency
```

This is for a script that edits or inspects the app's files — a bulk rename, a
one-off codemod. It is not a way to give the app a dependency: the app's own
packages are installed with `bun add`, and never anything that only runs on a
server.

## Scratch space

`/tmp` inside the sandbox is this session's scratch: a real directory on disk,
not RAM, kept across a restart of the session and removed with the app's
workspace when it goes stale. Put throwaway environments and intermediate files
there — `uv` already caches there — and keep them out of the app folder:

```sh
uv run --with pillow /tmp/thumbnails.py
```

A virtualenv or cache committed to the app's repo is a mistake the platform's
`.gitignore` will catch, but the file still should not be there. The app folder
is the user's app, not your workspace.
