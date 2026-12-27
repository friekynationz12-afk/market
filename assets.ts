import { apiBase, getAppId } from "./app.js";
import { request, responseError } from "./http.js";

export interface Asset {
  id: string;
  name: string;
  size: number;
  mime: string;
  url: string;
  visibility?: string;
}

/**
 * App assets — the app's files, kept in the platform's store and reached at
 * `__assets/` in a handle function, split into `__assets/public/` (served
 * anonymously) and `__assets/private/` (guarded by the session cookie). They
 * are not part of the app's git repo. Both are served through ONE route:
 * `/__assets/<public|private>/<filepath>?app_id=<app_id>`.
 *
 * To show an asset in the app, reference its serving URL — use `url()` below,
 * or write the `/__assets/...` path raw in code. Never copy assets into
 * `static/` or `cp`/`ln` between `__assets` and `static`. The app's own
 * `assets/` folder (a Vite output, a `public/assets/`, a `src/assets/`) is a
 * different thing and is never the platform store.
 */
export const ASSETS_PREFIX = "/__assets";

export const assets = {
  async list(): Promise<Asset[]> {
    const { base, headers } = await apiBase();
    const res = await fetch(`${base}/assets`, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw await responseError(res);
    return res.json();
  },

  /**
   * Upload an app-wide asset. Requires the app's owner or an invited editor
   * (the desk); a signed-in app user's own upload is `uploadUser`.
   */
  async upload(
    file: File | Blob,
    filename?: string,
    visibility: "public" | "private" = "private",
  ): Promise<Asset> {
    const { base, headers } = await apiBase();
    const fd = new FormData();
    fd.append(
      "file",
      file,
      filename || (file instanceof File ? file.name : "file"),
    );
    fd.append("visibility", visibility);
    const res = await fetch(`${base}/assets`, {
      method: "POST",
      headers: Object.fromEntries(
        Object.entries(headers).filter(
          ([k]) => k.toLowerCase() !== "content-type",
        ),
      ),
      body: fd,
      signal: AbortSignal.timeout(310_000),
    });
    if (!res.ok) throw await responseError(res);
    return res.json();
  },

  /**
   * Upload a file owned by the signed-in app user. The owner is the session's
   * user id (never a body field): the file lands under
   * `private/users/<user_id>/` and only that user, or the app's owner and the people who work on it,
   * can fetch it. Returns the same Asset shape as `list()`.
   */
  async uploadUser(file: File | Blob, filename?: string): Promise<Asset> {
    const { base, headers } = await apiBase();
    const fd = new FormData();
    fd.append(
      "file",
      file,
      filename || (file instanceof File ? file.name : "file"),
    );
    const res = await fetch(`${base}/assets/user`, {
      method: "POST",
      headers: Object.fromEntries(
        Object.entries(headers).filter(
          ([k]) => k.toLowerCase() !== "content-type",
        ),
      ),
      body: fd,
      signal: AbortSignal.timeout(310_000),
    });
    if (!res.ok) throw await responseError(res);
    return res.json();
  },

  /**
   * Hand one file to a public app without an account.
   *
   * For a form a visitor can fill without signing in: the file lands in the
   * app's throwaway `chat/` folder (kept `storage_chat_ttl_days`, guarded like a
   * private file), and the answer carries `path` — the location relative to
   * `/__assets` that a handle function reads. Nothing is served back to the
   * visitor; the file exists so the app can work on it. A private app refuses
   * this, and the platform challenge runs first.
   *
   * ```ts
   * const drop = await ahandle.assets.drop(file);
   * await ahandle.hfunc.run("parse-receipt", { file: drop.path });
   * ```
   */
  async drop(file: File | Blob, filename?: string): Promise<Asset & { path: string }> {
    const { base, headers } = await apiBase();
    const fd = new FormData();
    fd.append(
      "file",
      file,
      filename || (file instanceof File ? file.name : "file"),
    );
    const res = await fetch(`${base}/assets/anonymous`, {
      method: "POST",
      headers: Object.fromEntries(
        Object.entries(headers).filter(
          ([k]) => k.toLowerCase() !== "content-type",
        ),
      ),
      body: fd,
      signal: AbortSignal.timeout(310_000),
    });
    if (!res.ok) throw await responseError(res);
    return res.json();
  },

  /** The signed-in app user's own uploaded files, newest first. */
  async listUser(): Promise<Asset[]> {
    const { base, headers } = await apiBase();
    const res = await fetch(`${base}/assets/user`, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw await responseError(res);
    return res.json();
  },

  /** Delete one of the signed-in user's files. `id` is the path returned by
   * `uploadUser`/`listUser` (e.g. `users/<id>/photo.png`). */
  async removeUser(id: string): Promise<void> {
    const { base, headers } = await apiBase();
    const res = await fetch(
      `${base}/assets/user?path=${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!res.ok) throw await responseError(res);
  },

  /**
   * A signed, expiring URL for one asset — for an email link or another origin
   * where the app session cookie is not sent. The app's code asks after its own
   * access check; the platform still refuses a caller who cannot reach the
   * asset. The result is a bearer URL: anyone holding it can fetch that one
   * file until `expires_at`.
   */
  async signedUrl(
    path: string,
    opts: { visibility?: "public" | "private"; expiresIn?: number } = {},
  ): Promise<{ url: string; expires_at: number }> {
    return request("/assets/sign", {
      path,
      visibility: opts.visibility ?? "private",
      expiresIn: opts.expiresIn ?? 3600,
    });
  },

  /** The unified serving URL for an asset (public or private). `path` is the
   * filepath relative to `__assets/<visibility>/` (e.g. `logo.png`,
   * `generated/foo.jpg`). */
  url(path: string, opts: { visibility?: "public" | "private" } = {}): string {
    const visibility = opts.visibility ?? "private";
    return `${ASSETS_PREFIX}/${visibility}/${path.replace(/^\/+/, "")}?app_id=${getAppId() ?? ""}`;
  },

  async remove(id: string): Promise<void> {
    const { base, headers } = await apiBase();
    const res = await fetch(`${base}/assets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw await responseError(res);
  },
};
