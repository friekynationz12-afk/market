/**
 * The page's SDK: `@apphandle/sdk/client`. This is what the app's browser
 * build imports.
 *
 * It carries the calls a page may make: identity (`auth`, `info`), settings,
 * analytics, payments, the public asset listing, `misc`, and `hfunc.run` — the
 * way a page asks a handle function for data. It deliberately does NOT carry
 * `email`, `ai`, `http`, `integrations` or private asset handling: those are
 * server-only, and a page that needs them calls a handle function.
 *
 * `db` is here because a collection declared `direct` may be read by a page.
 * For every other collection the db routes refuse a page and the app must call
 * a function (the hfunc entry, `hfunc.ts`, is what a function runs with).
 */

import { db } from './db.js';
import { info } from './info.js';
import { settings } from './settings.js';
import { hfunc } from './hfunc-call.js';
import { assets } from './assets.js';
import { misc } from './misc.js';
import { payments } from './payments.js';
import { analytics } from './analytics.js';
import { auth } from './auth.js';
import { desktop } from './desktop.js';
import { setChallengeSolver } from './http.js';
import { solve } from './pow.js';

// The page's proof-of-work solver; the hfunc entry never installs one.
setChallengeSolver(solve);
export { db };
export { info } from './info.js';
export { settings } from './settings.js';
export { hfunc } from './hfunc-call.js';
export { assets } from './assets.js';
export { misc } from './misc.js';
export { payments } from './payments.js';
export { analytics } from './analytics.js';
export { auth } from './auth.js';
export { desktop } from './desktop.js';
export type { DesktopFile, DesktopInfo, DesktopPlatform } from './desktop.js';
export { AHandleError } from './http.js';
export type { RequestOptions } from './http.js';
export type {
	AppHandleInfo,
	AppHandleUser,
	PageOptions,
	QueryOptions,
	RecordDoc,
	RecordPage
} from './types.js';

export const ahandle = {
	db,
	info,
	settings,
	hfunc,
	assets,
	misc,
	payments,
	analytics,
	auth,
	desktop
};
