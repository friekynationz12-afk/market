import { request } from './http.js';

/** In-app analytics. Track what happens inside the app — sign-ups, form
 *  submissions, button clicks. Events carry no user identity; only the name
 *  plus small props. Retention is 90 days. */
export const analytics = {
	async track(name: string, props?: Record<string, unknown>): Promise<{ ok: boolean }> {
		return request('/analytics', { name, props });
	}
};
