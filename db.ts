import { request } from './http.js';
import type {
	PageOptions,
	QueryOptions,
	RecordDoc,
	RecordPage
} from './types.js';

/**
 * Multi-tenant database access.
 *
 * Every operation is scoped server-side to the current app and to what the
 * caller may read in that collection. A collection is function-first: a page
 * may reach it only when the collection is declared `direct` (set with the
 * `ah_data_permissions` tool). Inside a handle function the run is the caller,
 * and the collection's level decides the ceiling: `user` = the caller's own
 * rows, `shared` = every row, `public` = everyone, with admins unfiltered at
 * every level. The app can only ever read and write its own records — never
 * another app's, whatever it declares.
 *
 * A record is `{ id, data, user, created, edited }` where `data` is the object
 * you saved and `user` is the platform's stamped author.
 */
export const db = {
	/**
	 * Create a record. Returns `{ id }`.
	 *
	 * The collection's `write` level decides whether you may add to it. As a
	 * page, the collection must also be declared `direct`; otherwise call a
	 * handle function instead. `write: admin` refuses anyone but the app's
	 * owner and editors; `user` accepts a row from any signed-in caller; `shared`
	 * also lets any signed-in caller change any row; `public` also accepts a row
	 * from a visitor who has not signed in. A visitor's row has no owner, so
	 * only `admin`, `shared` or `public` read can return it, and saving never
	 * sends mail.
	 */
	async save(
		collection: string,
		data: Record<string, unknown>,
		options: { idempotencyKey?: string } = {}
	): Promise<{ id: string; created: boolean }> {
		return request('/db/save', {
			collection,
			data,
			idempotencyKey: options.idempotencyKey ?? ''
		});
	},

	/**
	 * Create many records in one call (1–100). Returns `{ ids }`.
	 *
	 * Requires a signed-in caller even when the collection is declared
	 * `write: anyone`: a visitor-facing form saves one row at a time.
	 */
	async saveMany(
		collection: string,
		records: Record<string, unknown>[]
	): Promise<{ ids: string[] }> {
		return request('/db/save-many', { collection, records });
	},

	/** Count records matching a filter (same scoping as query). Returns `{ count }`. */
	async count(
		collection: string,
		filter: Record<string, unknown> = {},
		options: { owner?: string } = {}
	): Promise<{ count: number }> {
		return request('/db/count', { collection, filter, owner: options.owner });
	},

	/**
	 * Query records with a free-form Mongo filter on your `data` fields.
	 *
	 * The filter runs inside what the caller may read in this collection, so you
	 * can use any MongoDB operator: equality, ranges, regex, `$or`/`$and`, etc.
	 * A filter can only narrow the rows returned, never widen them.
	 *   - equality:          `{ status: 'active' }`
	 *   - range:             `{ price: { $gt: 10, $lte: 50 } }`
	 *   - regex:             `{ name: { $regex: 'widget', $options: 'i' } }`
	 *   - logical:           `{ $or: [ { a: 1 }, { b: 2 } ] }`
	 *
	 * Returns `[{ id, data, user, created, edited }]`, newest first unless a
	 * `sort` is given. `owner` narrows to rows stamped with one app-user id;
	 * `sort` accepts `created`, `edited`, `user` or a `data.*` key.
	 */
	async query<T = Record<string, unknown>>(
		collection: string,
		filter: Record<string, unknown> = {},
		options?: QueryOptions
	): Promise<RecordDoc<T>[]> {
		return request('/db/query', { collection, filter, ...options });
	},

	/** Fetch a single record by id. Returns `RecordDoc<T>` or 404. */
	async get<T = Record<string, unknown>>(
		collection: string,
		id: string
	): Promise<RecordDoc<T>> {
		return request('/db/get', { collection, id });
	},

	/**
	 * Partial update: merges the top-level keys of `data` into the stored
	 * record, keeping the rest. `update('products', id, { stock: 5 })` only
	 * changes `data.stock` — `name`/`price` are preserved. Pass `null` to clear
	 * a field. Returns `{ id }`.
	 */
	/**
	 * One page of records, keyset-paged by `(created, id)` newest first. The
	 * cursor stays correct while rows are inserted and stays fast past 10,000
	 * rows. Same read scope as `query`; a malformed cursor is a 400.
	 */
	async page<T = Record<string, unknown>>(
		collection: string,
		filter: Record<string, unknown> = {},
		options: PageOptions = {}
	): Promise<RecordPage<T>> {
		return request('/db/page', {
			collection,
			filter,
			limit: options.limit ?? 50,
			cursor: options.cursor ?? '',
			owner: options.owner
		});
	},

	/**
	 * Fetch up to 200 records by id. Same scope as `get`; a record the caller
	 * may not read is simply absent.
	 */
	async getMany<T = Record<string, unknown>>(
		collection: string,
		ids: string[]
	): Promise<RecordDoc<T>[]> {
		return request('/db/get-many', { collection, ids });
	},

	async update(
		collection: string,
		id: string,
		data: Record<string, unknown>,
		options: { ifVersion?: number } = {}
	): Promise<{ id: string; version: number }> {
		return request('/db/update', {
			collection,
			id,
			data,
			ifVersion: options.ifVersion
		});
	},

	/**
	 * Atomically add numbers to the stored `data` fields. One Mongo `$inc`, so
	 * two concurrent buyers cannot both read the same stock. Returns the updated
	 * record; a non-numeric stored value is a 409.
	 */
	async inc(
		collection: string,
		id: string,
		deltas: Record<string, number>
	): Promise<RecordDoc> {
		return request('/db/inc', { collection, id, deltas });
	},

	/** Delete a record by id. Returns `{ id }`. */
	async del(collection: string, id: string): Promise<{ id: string }> {
		return request('/db/delete', { collection, id });
	}
};
