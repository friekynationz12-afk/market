/**
 * App identity resolution.
 *
 * Apps are served at the root of their own subdomain (`<app_id>.<app_domain>`
 * and, when a slug is claimed, `<slug>.<app_domain>`). The app id is baked into
 * the build at scaffold time (`VITE_APP_ID`), so the SDK knows it without any
 * runtime injection.
 *
 * The USER is identified by a host-only cookie scoped to this app
 * (`ah_app_session`, established through the hosted per-app login — see
 * auth.ts). The SDK never sends (or reads) a bearer token.
 *
 * Inside an hfunc sandbox there is neither a build nor an origin cookie.
 * `configureSandbox()` points the same SDK at the platform gateway, which the
 * per-run identity socket answers for the run that presented the token — so
 * the app and the caller come from the run, not from this file. Public hfunc
 * traffic uses the box network directly.
 */

/** The app id baked into the page build or provided to the hfunc sandbox. */
export function getAppId(): string | null {
	const sandbox = (globalThis as any).process?.env as
		| Record<string, string>
		| undefined;
	if (sandbox?.AH_APP_ID) return sandbox.AH_APP_ID;
	const env = (import.meta as any).env as Record<string, string> | undefined;
	return env?.VITE_APP_ID || null;
}

let sandboxBase: string | null = null;

/**
 * Point the SDK at the platform gateway from inside an hfunc sandbox.
 *
 * Called by the hfunc runner before the snippet runs; app code never calls it.
 * Nothing here carries credentials — the run's identity is the socket it arrives
 * on — and the capabilities the function declared decide what it may reach.
 */
export function configureSandbox(base: string): void {
	sandboxBase = String(base || '').replace(/\/+$/, '') || null;
}

/** Build the base URL + headers for ahandle API calls. */
export async function apiBase(): Promise<{ base: string; headers: Record<string, string> }> {
	if (sandboxBase) {
		return { base: sandboxBase, headers: { 'Content-Type': 'application/json' } };
	}
	const appId = getAppId();
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (appId) headers['X-App-Id'] = appId;
	return { base: '/api/ahandle', headers };
}
