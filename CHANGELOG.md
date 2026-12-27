## 2026-11-23 — integrations are tool calls

- New: `integrations.provider(name).call(tool, input)` runs one of the
  provider's tools as the app owner and returns its result. `tools(query?)`
  lists that provider's tool names with their input schemas.
- Removed: `integrations.provider(name).fetch(path, options)`. The platform no
  longer relays REST paths: a provider credential belongs to the integration
  service, and an app addresses an operation by tool name instead of a URL,
  HTTP method and headers.
- What an app does about it: ask the assistant to change each
  `fetch('/v4/…')` call into the matching `call('googlesheets_…', {…})`; the
  assistant reads `tools()` for the exact names and inputs. Capability is now
  the provider's tool list rather than its whole REST API — a Gmail account is
  no longer offered at all, because that connector would need an OAuth app the
  platform does not register.

## 2026-11-19 — the desktop bridge

- New: `ahandle.desktop` (and the named `desktop` export) is the app's door to
  the platform's desktop shell. `desktop.available` is false in a browser; the
  common file and notification helpers then use their web equivalents
  (`files.save` downloads, `files.open` opens a file picker, `notifications.show`
  uses the Notification API). Desktop-only calls return or throw `unsupported`.
- New: `desktop.files.save/open`, `desktop.notifications.show`,
  `desktop.app.setAutoStart/getAutoStart`, `desktop.window.setTitle`,
  `desktop.shell.openExternal`, `desktop.call(capability, args)` and
  `desktop.on(event, handler)`.
- New: `desktop.app.invoke(channel, ...args)` and `desktop.app.on(channel, ...)`
  for the app's own `desktop/main.cjs` main-process channels. They work only when
  the app's desktop code exists; check `desktop.appIpc`. Raw app channels are
  exposed only when the page is the app's own origin; a redirect away from it
  gets a rejecting stub, not the app's main-process reach.
- `desktop.origin` is the app origin the shell trusts, for diagnostics.
- `ahandle.auth.login()` now opens the desk consent page in the browser. On the
  desktop it returns `{ mode: 'code' }` and the app calls `auth.redeemCode(code)`
  with the short code the page shows; the SDK supplies the PKCE verifier. The old
  desktop `apphandle-<app_id>://auth` deep-link return is removed. Web and Android
  still redirect with `?code=` and keep `handleCallback()`.
- What an app does about the desktop change: add a small code input to its login
  screen (the app owns the UI), call `redeemCode()`, and remove any desktop
  deep-link handling. The code is one-time and expires in ten minutes.
- `auth.redeemCode('')` (an empty or whitespace submission) throws without using
  up the pending sign-in; only a real code attempt consumes it.
- What an app does about it: use the helpers with feature detection; keep the web
  path working. Do not import Electron in the page. See the `desktop` topic and
  the `desktop` skill.

## 2026-11-15 — event names are no longer capped at 200

- `ahandle.analytics.track` now accepts up to 2,000 distinct event names per
  app (was 200). The call is unchanged: one name, optional small props, no
  visitor identity. An app that records one name per page or post can grow past
  200 without its events being dropped.
- What an app does about it: nothing. Existing event names keep working; the
  desk's Monitoring panel lists every name in the selected window.

## 2026-11-11 — native DB: platform-owned indexes, `page`, explicit limits

- `ahandle.db.collection(name).createIndex` is removed. The platform owns the
  index set: one wildcard `(app, collection, data.$**)` for arbitrary `data.*`
  filters, plus `(app, collection, created)`, `(app, collection, edited)` and
  `(app, collection, user, created)`; the platform keeps its own idempotency
  key. There is no app-declared unique index.
- `ahandle.db.collection(name).page({ filter?, sort?, projection?, limit?,
  cursor?, maxBytes? })` returns `{ records, next_cursor }`, keyset-paged by
  `created` or `edited`.
- `aggregate` accepts one top-level `$join` stage:
  `{ $join: { collection, localField, foreignField, as, filter?, sort?, limit? } }`.
  The server builds the scoped `$lookup`; raw `$lookup` stays blocked.
- `aggregate` and `distinct` answer 413 instead of silently truncating; the
  native read cap is **2,500 rows** (was 1,000), and `distinct` is 200 values.
- One platform call from an hfunc is capped at 8 MB request and 8 MB response
  (was 1 MB).
- What an app does about it: delete `createIndex` calls; check a unique rule in
  the write path before saving; use `page` for long lists; add `$limit` to a
  large aggregate or narrow a large `distinct`.

## 2026-11-09 — app files move to `/__assets`

- App file URLs moved from `/assets/...` to `/__assets/...`.
  `ahandle.assets.url()` now returns the new path. `upload`, `uploadUser`,
  `drop`, `list`, `listUser`, `remove`, `removeUser` and `signedUrl` are
  unchanged.
- What an app does about it: replace a literal `/assets/...` store URL in its
  code with `/__assets/...`. If it stored a full asset URL in a record or a
  setting, update the stored value — or store the asset id and call
  `ahandle.assets.url()` when rendering. The app's own `assets/` build folder
  is not the store and is unaffected.
- The app's backend folder is now `__backend/`. A handle function still imports
  from `/__backend`; code inside the folder and a `code_path` relative to it do
  not change. Rename the folder in an existing app.

## 2026-11-04 — `ai.video` takes a model and a reference image

- `ahandle.ai.video(prompt, { model, reference, seconds, resolution, aspectRatio,
  visibility })` — `model` names the video model the app runs on (omitted: the
  cheapest), and `reference` animates one of the app's own assets, making it
  image-to-video. The result now carries `price_usd`, the amount charged.
- `ahandle.ai.videoPrice({ model, seconds, resolution })` returns
  `{ price_usd, model, seconds, resolution }` — the same number the balance is
  charged — so an app can show the cost before the user commits.
- What an app does about it: if the app generates clips, pass `model` explicitly
  so the price is a decision rather than a default, and check `price_usd` in
  logs. A runtime caller can only reference a public file or its own; the
  agent's own tool may reference any app file.

## 2026-11-04 — AI video

- `ahandle.ai.video(prompt, { seconds, resolution, aspectRatio, visibility })`
  generates one clip and stores it in the app's files. It returns
  `{ok, path, url, model, seconds, resolution}` — a stored asset, not an expiring
  provider URL.
- What an app does about it: enable **AI video** in the app's capabilities before
  its signed-in users can call it, and check the price first — a clip is billed
  per generated second, so a five-second 720p clip costs what dozens of images
  do. The model is the app's own; the caller chooses only the length, resolution
  and aspect the model publishes.
- A clip takes seconds to minutes to render. Keep the request short and the page
  patient; the route is bounded by a 300-second provider timeout.

## 2026-11-04 — large results, and `runFile` is gone

- `ahandle.hfunc.run()` now returns a large result transparently. Above about a
  megabyte the platform stores the value in the caller's own file space and the
  SDK fetches it before resolving, so a long query or an export arrives as the
  value the snippet returned. App code needs no change. An anonymous caller has
  no folder to store it in, so a large result from one is still refused, with a
  message that says so.
- `ahandle.hfunc.runFile()` is **removed**. It sent a file through the platform
  API in both directions, which is why it was capped at 25 MB. A file now lives
  in the app's store: the person uploads through the app's file space
  (`ahandle.assets.uploadUser`), the snippet reads it at `/__assets/…`, and it
  writes its output there too. What an app does about it: replace
  `hfunc.runFile(slug, file, params)` with an upload followed by
  `hfunc.run(slug, { ...params, path })`, and read the output from the path the
  snippet returns. Nothing about a file passes through the function call any
  more, so the 25 MB ceiling is gone.
- `ahandle.assets.drop(file)` is new: a visitor with no account hands one file
  to a public app. It lands in the swept `chat/` folder, and the answer carries
  `path` — pass it to `hfunc.run(slug, { file: drop.path })`. This replaces what
  `runFile` did for anonymous callers.
- A file may now be up to 200 MB, a signed-in person may keep 5 GB of their own
  files in an app, and an app may grow to 500 GB (100,000 files).

## 2026-11-03 — auth login returns through the app file

- `ahandle.auth.login()` now sends the visitor back to the app's own native
  return scheme (`apphandle-<app_id>://auth`) when the page runs inside the
  platform's Android app file, instead of redirecting to the page origin. The
  shell receives that link and opens the app with `?code=`, so
  `handleCallback()` and the rest of the app code are unchanged.
- In a browser (including the desk preview) the redirect still goes to the
  page's own origin. No app needs a change.

## 2026-11-01 — app files leave the git repo

- App files (`___assets/` — uploads, generated images, chat attachments) now
  live in the platform's store, not in the app's git repository. The paths are
  unchanged (`/assets/<visibility>/...` for serving, `___assets` in the
  workspace, `/__assets` inside a handle function), so app code needs no change.
- What changed for an app: files are no longer committed, a deleted file can be
  recovered for 30 days, and chat attachments are cleared after 7 days. A file
  may be up to 100 MB, a person signed in to the app can keep 1 GB of their own
  files in it, and an app may hold 20,000 files. The first 2 GB in every app is
  included, storage above it is billed at $0.50 per GB per month from the
  account balance, and an app can grow to 200 GB. An upload that would cross a
  limit is refused, and the message names the limit.
- An hfunc that wrote files into `___assets` to "keep them with the app" still
  does; what it writes counts toward the app's storage, so it should delete the
  files it does not want to keep.

## 2026-10-31 — settings.update merges

- `ahandle.settings.update(data)` now merges the top-level keys you pass into
  the app's settings object; every key you leave out is kept. Until now it
  replaced the whole object, so a partial write (one timestamp, one flag) erased
  every other setting — including the app's image-model choice and a scheduled
  function's note of what it had already mailed.
- Keys are flat names (letters, digits, underscore, up to 64 characters), the
  same rule as record fields. A `null` value is stored as null.
- An app that sent the complete object on every save sees no change. An app that
  wrote one key no longer needs a read-modify-write, and a scheduled function
  that keeps bookkeeping in settings must still prefer stamping its rows.

## 2026-10-30 — the page DB is thin; the hfunc DB is native

- The page `db` now carries `save`, `saveMany`, `count`, `query`, `get`,
  `getMany`, `page`, `update`, `inc` and `delete`. `group`, `distinct`,
  `export`, `unique`, `upsert`, `updateMany`, `deleteMany` and `watch` are
  removed from the SDK and the API; use the hfunc native DB.
- The notifications, `payments.stats`, `analytics.query` and `db.watch`
  references are removed from the SDK reference and the services topic. The
  agent builds notifications/activity/live data as records + hfuncs.

## 2026-10-30 — two SDK entries; the feature paths removed

- The SDK now has two explicit entries: `@apphandle/sdk/client` (page: thin DB,
  auth, info/settings, assets, payments, analytics.track, `hfunc.run/stream`)
  and `@apphandle/sdk/hfunc` (native DB, users, jobs, email, AI, outbound HTTP,
  integrations, files). There is no `.` entry; the page and hfunc import the
  matching one.
- The page no longer carries jobs, notifications or the extended DB; the hfunc
  no longer carries auth, misc, pow or the generic hfunc call. The challenge
  solver is installed only by the client entry.
- Removed platform features: in-app notifications, `payments.stats`,
  `analytics.query` and `db.watch`. Notifications/activity/dashboards/live data
  are agent compositions over the native DB, records and the hfunc stream.
- The native DB (`ahandle.db.collection`) remains hfunc-only and page-denied.

# SDK changes

Newest first. One entry per change, plain words: what the new client replaces,
and what an app has to do about it. The copy in a workspace is replaced at every
session start, so an app built now already carries the newest client — this file
is how an app that fails after an update learns what changed.

## 2026-10-30 — delayed jobs

- `ahandle.jobs.enqueue(slug, params?, { runAt?, key?, maxAttempts? })` queues
  one function run for later and returns the job. Function-only; the run keeps
  the enqueuer's level and user id, so the function's audience is unchanged.
- `ahandle.jobs.list({ status?, slug?, limit?, cursor? })` and
  `ahandle.jobs.cancel(id)` show/cancel the caller's own jobs; the app team sees
  every job of the app.
- At-least-once: a worker can die after the function ran, so use `key` (the same
  key returns the same job) or an idempotent function when the run has a side
  effect. Jobs retry with backoff; a job that never succeeds ends `failed`.
- A finished job is kept 30 days. An app that did not enqueue needs to do
  nothing.

## 2026-10-30 — native DB writes and indexes for hfuncs

- `ahandle.db.collection(name)` adds `insertOne`, `insertMany`,
  `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, `findOneAndUpdate`,
  `bulkWrite` and `createIndex`.
- Writes use only the update operators on `data.*`; platform fields are never
  writable. The wrapper stamps `edited`/`version` and, on an upsert,
  `user`/`created`. Indexes are on `data.*`, app/collection-prefixed, 20 per
  collection.
- Same scope and page denial as the native reads; no joins, no watch.
- An app that did not use the native path needs to do nothing.

## 2026-10-30 — native DB reads for hfuncs

- `ahandle.db.collection(name)` adds the native read path for hfuncs:
  `find`, `findOne`, `aggregate`, `countDocuments` and `distinct`.
- Fields are the raw record (`data.*` plus `_id`, `user`, `created`, `edited`,
  `version`). Approved aggregate stages include `$facet`, `$group`, `$count`,
  `$bucket`, `$sample`; no `$lookup`/`$unionWith`/`$graphLookup`, no
  `$out`/`$merge`, no `$where`/`$function`/`$accumulator`, no watch.
- Reads are app/collection scoped, 5s max, 1,000 rows max. The page keeps the
  thin db path; this is hfunc-only.
- Native writes, indexes and watch are not in this slice.

## 2026-10-30 — upsert and the hfunc watch guard

- `ahandle.db.upsert(collection, filter, data)` updates the one row matching a
  non-empty filter or inserts it; returns the record plus `created`. Concurrent
  upserts need a unique field — the losing insert is a 409, never a silent
  duplicate.
- `ahandle.db.watch` now throws a clear error when `EventSource` is absent, so an
  hfunc call fails with a sentence instead of a ReferenceError.
- An app that did not upsert or watch needs to do nothing.

## 2026-10-30 — live watch for a direct collection

- `ahandle.db.watch(collection, { onRecord, onError?, since? })` returns
  `{ close }` and streams created/edited rows to the app's page. Page-only, and
  only for a `direct` collection; the server applies the same read scope as a
  page query.
- Events are best-effort and per-connection polled. A reconnect can repeat a
  row, and deletes are not events — refresh the list for those.
- The hfunc side has no watch: a stream held by a sandbox would hold a run slot.
  An app that did not watch needs to do nothing.

## 2026-10-30 — image input to AI text

- `ahandle.ai.chat` accepts content parts: `{ type: 'text', text }` and
  `{ type: 'image', asset, visibility? }` (an app asset the platform resolves
  for this caller) or `{ type: 'image', dataUrl }` (base64). Up to four images,
  5 MB each.
- The platform checks the caller's access to the asset, reads it, and inlines
  it; the provider never fetches an arbitrary URL. The model must support
  images; a model without vision returns the provider's error as a sentence.
- Text-only messages are unchanged. Documents are still not supported.

## 2026-10-30 — in-app notifications

- `ahandle.notifications.list({ limit?, cursor?, unreadOnly? })`,
  `count()` and `markRead({ ids?, all? })` are the signed-in caller's own
  inbox; they are page-safe.
- `ahandle.notifications.send(userId, { title, body?, kind?, url? })` creates one
  notice for an app user. Function-only; the target must have signed in to the
  app. It is not email and not push — the app shows the notice when it next
  loads or checks.
- Notices are kept for 90 days. An app that does not use them needs to do
  nothing.

## 2026-10-30 — AI JSON mode

- `ahandle.ai.chat(messages, { system, maxTokens, responseFormat: 'json' })`
  asks the app's model for one JSON object. The result carries `json` parsed
  from the answer; text is still available. An answer that is not valid JSON is
  a 502 with a sentence, never a silent string.
- The platform asks the provider's JSON mode where it has one and adds the
  instruction to the system prompt everywhere else; the app still cannot choose
  a model.
- An app that did not set `responseFormat` needs to do nothing.

## 2026-10-30 — signed asset URLs

- `ahandle.assets.signedUrl(path, { visibility?, expiresIn? })` returns
  `{ url, expires_at }`: a bearer URL for one asset that works without the app
  session cookie, for an email link or another origin.
- The platform checks the caller's reach before signing (owner/editor/builder
  any app asset; an app user a public asset or their own `users/<id>/` file; a
  visitor a public asset on a public app). The URL itself is a bearer grant for
  that one file until it expires.
- Expiry is between 60 seconds and 24 hours; the default is one hour. Signing
  needs the platform's auth secret; without it the call is a 503.
- An app that did not sign a URL needs to do nothing.

## 2026-10-30 — payment history, payment stats and analytics read

- `ahandle.payments.list({ limit?, cursor? })` returns the current user's
  payments as buyer or seller, newest first, with `next_cursor`.
- `ahandle.payments.stats()` returns lifetime/today totals, counts per status
  and recent payments. Owner, editor or builder only; an app user is refused.
- `ahandle.analytics.query({ name?, days? })` returns daily event counts
  (`{ days, series }`), optionally for one event name. Function-only: a page
  cannot read the app's event history. Aggregates carry no user identity.
- An app that did not use these needs to do nothing.

## 2026-10-30 — email attachments and reply-to

- `ahandle.email.send({ to, subject, text?, html?, replyTo?, attachments? })`.
  `replyTo` sends replies to another address; the From remains the platform's.
  `attachments` takes up to five app asset ids (public, private or per-user),
  5 MB total.
- Sends are still one recipient per call, metered, and capped per app per day.
- An app that did not attach a file or set a reply-to needs to do nothing.

## 2026-10-30 — bounded record export

- `ahandle.db.export(collection, filter?, { format?, owner?, limit? })` returns
  `{ format, content, count, truncated }` for the rows the caller may read, as
  JSON (default) or CSV.
- The result is bounded to 10,000 rows and about 5 MB; `truncated` says either
  bound cut it, so an app never silently receives a partial file as complete.
  CSV starts with `id,user,created,edited,version`, then the union of `data`
  keys; nested values are compact JSON.
- Same read scope as `query`; the page still needs a `direct` collection. An app
  that did not export needs to do nothing.

## 2026-10-30 — idempotent saves and unique fields

- `ahandle.db.save(collection, data, { idempotencyKey })` now returns
  `{ id, created }`; the same key returns the row the first attempt wrote, so a
  retried form does not double-submit. The key is at most 128 characters, and a
  unique app-scoped index makes two concurrent retries safe.
- `ahandle.db.unique(collection, field)` declares one top-level `data` field
  unique within the app's collection. Existing duplicates are refused with a
  409; a duplicate write afterwards is a 409. Function-only; the page cannot
  change the schema.
- An app that did not pass a key or declare a unique field needs to do nothing.
  `save` gained `created`; existing callers can ignore it.

## 2026-10-30 — versioned records and atomic increments

- Every record now carries a numeric `version`, returned by `query`/`get`/
  `page`/`inc`. It starts at 1, increments on every update, and is platform-
  managed.
- `ahandle.db.update(collection, id, data, { ifVersion })` is a compare-and-swap
  when `ifVersion` is passed: if the record changed since it was read, the call
  is a 409 and the write does not happen. It returns `{ id, version }`.
- `ahandle.db.inc(collection, id, { field: delta })` applies one Mongo `$inc`
  atomically and returns the updated record. Use it for stock, counters and
  capacity instead of read-modify-write.
- Records created before this change have no stored `version` and read as `0`;
  the first update creates the next value. New records start at 1.
- An app that did not pass `ifVersion` or call `inc` needs to do nothing.

## 2026-10-30 — aggregation and cursor paging

- `ahandle.db.page(collection, filter?, { limit?, cursor?, owner? })` returns
  `{ records, next_cursor }`, keyset-paged by `(created, id)` newest first. The
  cursor stays correct while rows are inserted and stays fast past 10,000 rows;
  a malformed cursor is a 400.
- `ahandle.db.group(collection, { by, sum?, filter?, owner?, limit? })` returns
  `{ rows: [{ value, count, sum? }] }`, largest count first, at most 200 groups.
  `sum` is optional and ignores non-numeric values.
- `ahandle.db.distinct(collection, field, filter?, { owner?, limit? })` returns
  `{ values }`, sorted, at most 200.
- All three use the same read scope as `query`; the page still needs a `direct`
  collection. An app that did not use them needs to do nothing.

## 2026-10-30 — bulk data operations

- `ahandle.db.getMany(collection, ids)` fetches up to 200 records in one call;
  the same read scope applies, so a row the caller may not read is absent.
- `ahandle.db.updateMany(collection, filter, data, { owner?, all? })` applies one
  shallow merge to every row the caller may write; returns `{ matched, modified }`.
- `ahandle.db.deleteMany(collection, filter, { owner?, all? })` deletes them;
  returns `{ deleted }`.
- Both refuse an empty filter unless `all: true` is passed, and `all` still runs
  inside the collection's write scope — it means "every row I can write", never
  every row in the store.
- An app that did not use bulk needs to do nothing; the methods are additive.

## 2026-10-30 — status errors, typed records and request timeouts

- Every SDK call now throws `AHandleError` with `status`, `message` and an
  optional `code`, exported from `@apphandle/sdk`. Branch on `status` (for
  example `402` for an empty balance) instead of matching the message. A network
  or timeout failure uses `status: 0`.
- `ahandle.db` reads and writes are typed: `RecordDoc<T>` is
  `{ id, data, user, created, edited }`; `query<T>`/`get<T>` accept a row type.
  `query` is newest-first unless `sort` is given; `owner` narrows to one
  app-user id. `count` accepts `owner`.
- A normal request times out after 60 seconds; `hfunc.run` allows the full
  five-minute run, and `ai.chat` / `ai.image` / `http` use a longer limit. An
  abort or timeout is an `AHandleError` with `status: 0`.
- An app that did not read the new fields needs to do nothing; they are
  additive. An app that catches `Error` still catches `AHandleError`.

## 2026-10-30 — records carry their author and last edit

- Every `ahandle.db.query`/`get` result now includes `user` (the platform-stamped
  author) and `edited` (the last write), beside `id`, `data`, `created`. Both are
  read-only; the author is the platform's stamp, never a field you write.
- `query` is newest-first unless `sort` is given. `sort`/`owner` can address the
  record envelope: `created`, `edited`, `user`; `owner` narrows to one app-user
  id. Other sort keys remain `data.*`. `count` accepts `owner` too.
- An app that only read `id`, `data`, `created` needs to do nothing; the new
  fields are additive.

## 2026-10-30 — app users from a handle function

- `ahandle.users.list({ search?, cursor?, limit? })`, `get(userId)`,
  `update(userId, { data?, blocked? })` and `remove(userId)` reach the people
  who signed in to the app. The function must declare the new `users`
  capability; the page SDK does not export it.
- `name`/`email`/`image` are the platform's consented copy and are read-only.
  `data` is app-owned JSON (shallow merge, key-sanitized, 16 KB) for roles,
  preferences, assignments and any other fields the app wants. `blocked` is the
  platform access state.
- There is no `create`: only the app's hosted login may mint a binding, because
  a row without a real AppHandle account would be a dangling identity. Roles and
  permissions remain the app's own records; the platform ships no role model.
- An app that does not use this needs to do nothing; the module is additive.

## 2026-10-30 — AI images behind a handle function

- `ahandle.ai.image(prompt, options)` generates or edits one image from a handle
  function that declares the new `ai_image` capability. `options.refs` is the
  edit path; `options.visibility` is required and is the app's choice — `user` (the
  caller's private folder), `public`, or `private` (the app-wide private
  folder). The platform maps that choice to the serving rule; it does not choose
  for the app. There is no model argument: the app's image model is the owner's
  setting.
- The app's owner must enable `ai_image` for the app's signed-in users; the
  owner, an editor and a hired AppHandler can always call while building. The
  page SDK still does not export `ai`.
- `ahandle.info.app()` now returns `features` (`ai_text`, `ai_image`), so a page
  can hide a feature the owner has not enabled.
- An app that does not use images needs to do nothing. An app that called
  `ahandle.ai.chat` keeps working: `ai_text` is on by default.

## 2026-10-29 — streams, inbound hooks, per-user files

- `ahandle.hfunc.stream(slug, params, handlers)` runs a function and receives its
  `emit(event)` calls as they happen (`onEvent`, `onResult`, `onError`), returning
  an `abort()` handle. One run per stream, five-minute cap. Admission is the same
  as `run`: anonymous callers on a public app answer the platform challenge (the
  client does this and retries).
- `ahandle.hfunc.runFile(slug, file, params)` sends a file and returns the
  function's output as a `Blob` (25 MB cap); same admission as `run`. The function sees
  `ctx.file = {path, name, type, size}` and returns
  `{file: "/sandbox/output/…", type}`.
- `ahandle.assets.uploadUser(file)`, `listUser()` and `removeUser(id)` are the
  signed-in app user's own files. The owner is the session user id, never a body
  field; the file lives under `private/users/<user_id>/` and only that user (or
  the app's owner and the people who work on it) can fetch it.
- An hfunc can now be exposed at an inbound URL
  (`https://<app_id>.<domain>/api/hooks/<slug>`) with an `http` declaration; the
  app itself calls nothing new. `hmac` is platform-signed; `webhook` runs as the
  owner so the function verifies the provider's own signature from the raw body;
  `public` is anonymous. GET/POST and json/text responses are supported.
- No app has to change an existing call: `run()` is unchanged and the new
  surfaces are additive.

## 2026-10-29 — the page gets a smaller SDK; data is function-first

- `@apphandle/sdk` in the page now resolves to the client surface: `db`, `info`,
  `settings`, `hfunc`, `assets`, `misc`, `payments`, `analytics`, `auth`.
  `email`, `ai`, `http` and `integrations` are not exported there any more; they
  exist only inside a handle function, which runs the full SDK.
- A page's `ahandle.db` call is refused unless the collection is declared
  `direct`. Data reads and writes belong in a handle function; it receives the
  caller as `ctx` (`ctx.user`, `ctx.audience`, `ctx.appId`).
- Collection levels are now `admin` / `user` / `shared` / `public` for both read
  and write; admins are implicit in every level. Old names map: `own` → `user`,
  `admins` → `user`, `signed-in` → `shared`, `anyone` → `public`.
- What an app does about it: move every `ahandle.db`, `ahandle.email`,
  `ahandle.ai`, `ahandle.http` and `ahandle.integrations` call into a handle
  function, and have the page call `ahandle.hfunc.run`. An import of a removed
  module fails at build.
- Symptom with an old client: a page's db call returns 403, "This list is served
  by a handle function".

## 2026-10-29 — the platform's own bot check replaces Turnstile

- `ahandle.captcha` is gone. There is no captcha to call, no widget to load and
  no key anywhere. The platform challenges anonymous actions itself — running a
  handle function, making an outbound call, and every anonymous insert into a
  collection declared `write: public` — and this client answers that challenge
  and retries by itself.
- The challenge header is `X-AH-Challenge`. The old `X-AH-Captcha` handshake and
  the `challenges.cloudflare.com` script are removed.
- An app that still calls `ahandle.captcha.*` fails on that call. Delete the
  calls; a public form needs nothing in their place.
- Symptom when an app answers with an old client: the form shows "This needs a
  quick security check. Please try again…" and no row is saved.
