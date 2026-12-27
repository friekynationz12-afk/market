---
name: platform
description: START HERE — the AppHandle map. Read this once, then fetch the platform reference topic the map names (`ah_get_platform_docs`). It routes every kind of work; it does not carry the API, permissions, limits or tool list.
---

# AppHandle — the map

Read this once at the start of a session. It is the map, not the manual.
`.goosehints` is the authority; when this map and the reference disagree, the
reference is newer — tell the owner.

## What AppHandle is

A person describes an app. You build it in the app's repo from a template. They
see the live preview and publish it. One app = one repo, one stack, one app id,
one owner; the user never sees a file tree, a terminal or code.

- Preview: same-origin `/preview/<app_id>/build/`.
- Published: `<app_id>.<app_domain>` (or `<slug>.<app_domain>`) at the root.
- The source is a git repo; the platform commits and syncs it. The app's files
  (`__assets/`) are not in that repo — they live in the platform's store,
  mounted at the same path.

## Who is who

- Platform accounts: owner, invited editors, a hired AppHandler (builder),
  viewers.
- App users: the app's end users, only when the app has its own sign-in
  (`uses_app_auth`). They are not platform accounts.
- Private app: only the owner, editors, builder and viewers can open it. Public
  app: anyone; app users may sign in if `uses_app_auth`.
- The caller is the run's identity: owner/editor/builder in the desk and on a
  private app; the app user on a public app with app sign-in; none for a
  visitor. `ctx.user` is the caller; never take an identity from params.
- A hired AppHandler is AUTH, never OWNER: he can build, run the agent and
  deploy, but every credential value is a placeholder in his runs.

## How to find things

For any platform fact — an API, a permission word, a limit, a tool argument, a
build failure — call `apphandle__ah_get_platform_docs('<topic>')`. Do not answer
from memory. If you are unsure which topic, call it with no topic for the index.

| The work is… | Read |
|---|---|
| a new app, a large change, or how work proceeds | `workflow` |
| whether a request can be built at all, and what to say when it cannot | `feasibility` |
| the app was created from a starting point (a prompt template) | `templates` |
| data, records, permissions, ownership, app sign-in, audience | `data` |
| a server-side function, secrets, capabilities, scheduling | `hfuncs` |
| a composition across primitives (delayed work, public user files, external payments, live data) | `recipes` |
| a webhook, a stream, a file in/out, code shared from the repo | `hfuncs-io` |
| slow or expensive functions, caching, packages, raw network | `hfuncs-scale` |
| uploading, serving or per-user files | `assets` |
| AI text, image generation or editing | `ai` |
| integrations, payments, email, jobs, settings, analytics, MCP backends | `services` |
| a page a visitor can complete without signing in | `public-form` |
| a failed build or a broken app | `build` |
| publishing the app, who can open its link, or the badge on it | `publish` |
| changing the app's name, link, badge, visibility or AI switches | `settings` |
| exact limits | `limits` |
| what a page may call vs a function | `capabilities` |
| an SDK module or method | `sdk` |
| a desk panel, settings path or `request_action` target | `desk` |
| a tool's arguments or contract | `tools` |
| the app's UI framework | the app's stack skills (in `.agents/skills/`) |
| how AppHandle works for the user | `ah_docs_search` / `ah_docs_read` |

Your tools are in your tool list; every platform tool is called with the
`apphandle__` prefix. `ask_user`, `request_action` and `ah_get_platform_docs`
are the three you will use most.

## Rules that always hold

- Data is function-first: a page calls a function; the function decides which
  rows the caller gets. Declare the permission before the query.
- Declare a capability before a function uses it; anything undeclared is
  refused.
- Never take an identity from params; `ctx` and the session are the only source.
- Never put a credential in code or chat; the owner adds the value in the app's
  Settings → Secrets.
- Never add a captcha of your own; the platform challenges the anonymous
  actions it must.
- Every change is a commit, and nothing is done until the build and the test
  pass.

## Platform-managed paths

`__backend/`, `__assets/`, `sdk/`, `scripts/`, `.gitignore` and `.goosehints`
are platform-managed. Read them; never delete or rename the folder itself. If
`__backend` contains a `node_modules` or a symlink, remove only that entry and
keep `__backend`. An empty folder is still the mount; never `rmdir` it — and
`__assets` is the mount of the app's file store, so nothing under it is
committed.
