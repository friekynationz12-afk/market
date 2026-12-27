/**
 * Hosted per-app login (auth-as-a-service).
 *
 * The desk session cookie is host-only (apex origin), so a deployed app at
 * `<app>.<app_domain>` cannot read the visitor's desk identity directly.
 * Instead the app sends the visitor to the desk's hosted consent page
 * (`/authorize/<app_id>`), where they sign in with their AppHandle account
 * and approve sharing their name and email with this app.
 *
 * On the web and Android the desk redirects back with a one-time `?code=`,
 * which `handleCallback()` exchanges for a host-only `ah_app_session` cookie
 * scoped to this app. In the desktop shell there is no custom-scheme redirect:
 * the consent page shows a short code, the app asks the user for it, and
 * `redeemCode()` exchanges it with the PKCE verifier. In-app db/hfunc/payments
 * calls then authenticate with that cookie.
 */

import { apiBase, getAppId } from './app.js';
import { desktop } from './desktop.js';
import type { AppHandleUser } from './types.js';

/**
 * The desk (apex) origin. In dev a deployed app lives at `<app>.localhost`,
 * so the desk is the apex loopback (`localhost` with the same port); on the
 * desk host itself it is the same origin. In production the desk is the
 * apex domain.
 */
function deskOrigin(): string {
	const host = window.location.hostname;
	if (host === 'localhost') return window.location.origin;
	if (host.endsWith('.localhost')) {
		const port = window.location.port ? `:${window.location.port}` : '';
		return `${window.location.protocol}//localhost${port}`;
	}
	return 'https://apphandle.com';
}

/**
 * This app's origin + path — the redirect target the consent page sends the
 * visitor back to. The path is kept so path-based deployments (e.g. the
 * desk preview at `/preview/<id>/build/`) land on the app, not the origin
 * root (where nothing would consume the one-time code).
 */
function appOrigin(): string {
	const u = new URL(window.location.href);
	const defaultPort =
		(u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80');
	const port = u.port && !defaultPort ? `:${u.port}` : '';
	return `${u.protocol}//${u.hostname}${port}${u.pathname}`;
}

/** The Android app file's native return scheme, or null in a browser. The
 * Android shell registers `apphandle-<app_id>://auth` and loads `/?code=`;
 * the web SDK never uses a custom scheme. */
function nativeReturn(appId: string): string | null {
	const capacitor = (window as unknown as {
		Capacitor?: { isNativePlatform?: () => boolean };
	}).Capacitor;
	if (capacitor?.isNativePlatform?.()) return `apphandle-${appId}://auth`;
	return null;
}

const VERIFIER_KEY = 'ah:desktop:auth-verifier';
let memoryVerifier = '';

function storeVerifier(value: string): void {
	memoryVerifier = value;
	try {
		window.sessionStorage.setItem(VERIFIER_KEY, value);
	} catch {
		// Private mode can refuse storage; the in-memory value still works for
		// the same page while the browser is open.
	}
}

function takeVerifier(): string {
	let value = memoryVerifier;
	try {
		value = window.sessionStorage.getItem(VERIFIER_KEY) || value;
	} catch {
		// Use the in-memory value.
	}
	memoryVerifier = '';
	try {
		window.sessionStorage.removeItem(VERIFIER_KEY);
	} catch {
		// Nothing to clean.
	}
	return value;
}

function base64url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function pkce(): Promise<{ verifier: string; challenge: string }> {
	const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(verifier)
	);
	return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/** Start the hosted login.
 *
 * On desktop this opens the consent page in the system browser and returns
 * `{ mode: 'code' }`; the app must show a code input and call `redeemCode()`.
 * On the web and Android it navigates/redirects as before and returns nothing.
 */
export async function login(): Promise<{ mode: 'code' } | void> {
	if (typeof window === 'undefined') return;
	const appId = getAppId();
	if (!appId) return;
	if (desktop.available) {
		const { verifier, challenge } = await pkce();
		storeVerifier(verifier);
		const url = `${deskOrigin()}/authorize/${encodeURIComponent(appId)}?mode=code&challenge=${encodeURIComponent(challenge)}&redirect=${encodeURIComponent(appOrigin())}`;
		await desktop.shell.openExternal(url).catch(() => window.location.assign(url));
		return { mode: 'code' };
	}
	const redirect = nativeReturn(appId) ?? appOrigin();
	window.location.assign(
		`${deskOrigin()}/authorize/${encodeURIComponent(appId)}?redirect=${encodeURIComponent(redirect)}`
	);
}

/** Finish the desktop code login. The app shows the code the consent page
 * displayed; the PKCE verifier proves this page started the request. */
export async function redeemCode(code: string): Promise<AppHandleUser | null> {
	if (typeof window === 'undefined') return null;
	const normalized = String(code || '')
		.replace(/[^a-z0-9]/gi, '')
		.toUpperCase();
	if (!normalized) {
		throw new Error('Enter the code shown in the browser.');
	}
	const verifier = takeVerifier();
	if (!verifier) {
		throw new Error('Start the sign-in again to get a new code.');
	}
	const { base, headers } = await apiBase();
	const res = await fetch(`${base}/app-session/exchange`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ code: normalized, code_verifier: verifier }),
		signal: AbortSignal.timeout(30_000)
	});
	if (!res.ok) {
		const data = await res.json().catch(() => ({}));
		const detail = (data as { detail?: string }).detail;
		throw new Error(detail || 'The code is not valid. Start the sign-in again.');
	}
	const data = await res.json();
	return (data.user ?? null) as AppHandleUser | null;
}

/** Complete the login flow: exchange the one-time `?code=` the desk
 * redirected back with for the app-scoped session cookie, clean the URL,
 * and return the consented profile (null when there is no code or the
 * exchange failed — the code is single-use and short-lived). */
export async function handleCallback(): Promise<AppHandleUser | null> {
	if (typeof window === 'undefined') return null;
	const url = new URL(window.location.href);
	const code = url.searchParams.get('code');
	if (!code) return null;
	url.searchParams.delete('code');
	window.history.replaceState(null, '', url.toString());
	const { base, headers } = await apiBase();
	try {
		const res = await fetch(`${base}/app-session/exchange`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ code }),
			signal: AbortSignal.timeout(30_000)
		});
		if (!res.ok) return null;
		const data = await res.json();
		return (data.user ?? null) as AppHandleUser | null;
	} catch {
		return null;
	}
}

/** The visitor's profile for this app, or null when they have not signed in
 * through the app's login yet. */
export async function user(): Promise<AppHandleUser | null> {
	const { base, headers } = await apiBase();
	try {
		const res = await fetch(`${base}/app-session`, {
			headers,
			signal: AbortSignal.timeout(30_000)
		});
		if (!res.ok) return null;
		const data = await res.json();
		return (data.authenticated ? (data.user ?? null) : null) as AppHandleUser | null;
	} catch {
		return null;
	}
}

/** End the in-app session: clears the app-scoped cookie. The visitor's desk
 * account stays signed in, and the app's connected-users record is kept. */
export async function logout(): Promise<void> {
	const { base, headers } = await apiBase();
	try {
		await fetch(`${base}/app-session/logout`, {
			method: 'POST',
			headers,
			signal: AbortSignal.timeout(30_000)
		});
	} catch {
		/* the local session is already gone; a failed clear is not an app error */
	}
}

export const auth = { login, redeemCode, handleCallback, user, logout };
