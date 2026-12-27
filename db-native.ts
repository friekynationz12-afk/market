import { request } from './http.js';
import type { RecordDoc } from './types.js';

/** Options for the native read path. Fields are raw record paths:
 *  `data.*` plus the platform envelope (`_id`, `user`, `created`, `edited`,
 *  `version`). There are no joins and no writes on this surface. */
export interface NativeFindOptions {
	filter?: Record<string, unknown>;
	sort?: Record<string, 1 | -1>;
	projection?: Record<string, 0 | 1>;
	limit?: number;
	skip?: number;
}

export interface NativePageOptions {
	filter?: Record<string, unknown>;
	/** One platform timestamp field; the cursor resumes the same ordering. */
	sort?: { created?: 1 | -1; edited?: 1 | -1 };
	projection?: Record<string, 0 | 1>;
	limit?: number;
	cursor?: string;
	/** Stop before the page exceeds this many JSON bytes. */
	maxBytes?: number;
}

export interface NativePage {
	records: RecordDoc[];
	next_cursor: string | null;
}

export interface NativeUpdateResult {
	matched: number;
	modified: number;
	upserted: string | null;
}

export interface NativeBulkResult {
	inserted: number;
	matched: number;
	modified: number;
	deleted: number;
	upserted: number;
}

export type NativeUpdate = Record<string, Record<string, unknown>>;

export type NativeBulkOp =
	| { insertOne: { document: Record<string, unknown> } }
	| {
			updateOne: {
				filter: Record<string, unknown>;
				update: NativeUpdate;
				upsert?: boolean;
			};
	  }
	| {
			updateMany: {
				filter: Record<string, unknown>;
				update: NativeUpdate;
				upsert?: boolean;
			};
	  }
	| { deleteOne: { filter: Record<string, unknown> } }
	| { deleteMany: { filter: Record<string, unknown> } };

export interface NativeCollection {
	find(options?: NativeFindOptions): Promise<RecordDoc[]>;
	page(options?: NativePageOptions): Promise<NativePage>;
	findOne(options?: {
		filter?: Record<string, unknown>;
		projection?: Record<string, 0 | 1>;
	}): Promise<RecordDoc | null>;
	aggregate(pipeline: Record<string, unknown>[]): Promise<unknown[]>;
	countDocuments(filter?: Record<string, unknown>): Promise<{ count: number }>;
	distinct(field: string, filter?: Record<string, unknown>): Promise<unknown[]>;
	insertOne(data: Record<string, unknown>): Promise<RecordDoc>;
	insertMany(records: Record<string, unknown>[]): Promise<{ ids: string[] }>;
	updateOne(
		filter: Record<string, unknown>,
		update: NativeUpdate,
		options?: { upsert?: boolean }
	): Promise<NativeUpdateResult>;
	updateMany(
		filter: Record<string, unknown>,
		update: NativeUpdate,
		options?: { upsert?: boolean }
	): Promise<NativeUpdateResult>;
	deleteOne(filter: Record<string, unknown>): Promise<{ deleted: number }>;
	deleteMany(filter: Record<string, unknown>): Promise<{ deleted: number }>;
	findOneAndUpdate(
		filter: Record<string, unknown>,
		update: NativeUpdate,
		options?: { upsert?: boolean }
	): Promise<RecordDoc | null>;
	bulkWrite(operations: NativeBulkOp[]): Promise<NativeBulkResult>;
}

/**
 * The hfunc's native read collection. It mirrors the raw record document with
 * a sanitizer on the platform: `find`, `findOne`, `page`, `aggregate`,
 * `countDocuments` and `distinct`. Scoped to this app and the logical
 * collection; a page never
 * gets this path.
 *
 * Native reads and writes are here. Indexes are platform-owned and not part of
 * this surface. Watch is deliberately absent: a live view is the hfunc's own
 * loop + `emit`, consumed by the page's `hfunc.stream`.
 */
function makeCollection(name: string): NativeCollection {
	return {
		find: (options: NativeFindOptions = {}) =>
			request('/db/native', { collection: name, op: 'find', args: { ...options } }),
		page: (options: NativePageOptions = {}) =>
			request('/db/native', { collection: name, op: 'page', args: { ...options } }),
		findOne: (options = {}) =>
			request('/db/native', { collection: name, op: 'findOne', args: { ...options } }),
		aggregate: (pipeline) =>
			request('/db/native', {
				collection: name,
				op: 'aggregate',
				args: { pipeline }
			}),
		countDocuments: (filter = {}) =>
			request('/db/native', {
				collection: name,
				op: 'count',
				args: { filter }
			}),
		distinct: (field, filter = {}) =>
			request('/db/native', {
				collection: name,
				op: 'distinct',
				args: { field, filter }
			}),
		insertOne: (data) =>
			request('/db/native', {
				collection: name,
				op: 'insertOne',
				args: { data }
			}),
		insertMany: (records) =>
			request('/db/native', {
				collection: name,
				op: 'insertMany',
				args: { records }
			}),
		updateOne: (filter, update, options = {}) =>
			request('/db/native', {
				collection: name,
				op: 'updateOne',
				args: { filter, update, upsert: options.upsert ?? false }
			}),
		updateMany: (filter, update, options = {}) =>
			request('/db/native', {
				collection: name,
				op: 'updateMany',
				args: { filter, update, upsert: options.upsert ?? false }
			}),
		deleteOne: (filter) =>
			request('/db/native', {
				collection: name,
				op: 'deleteOne',
				args: { filter }
			}),
		deleteMany: (filter) =>
			request('/db/native', {
				collection: name,
				op: 'deleteMany',
				args: { filter }
			}),
		findOneAndUpdate: (filter, update, options = {}) =>
			request('/db/native', {
				collection: name,
				op: 'findOneAndUpdate',
				args: { filter, update, upsert: options.upsert ?? false }
			}),
		bulkWrite: (operations) =>
			request('/db/native', {
				collection: name,
				op: 'bulkWrite',
				args: { operations }
			})
	};
}

export const collection = makeCollection;
