/**
 * The desktop bridge: `ahandle.desktop`.
 *
 * In a browser this module is still importable; `available` is false and the
 * common file/notification helpers use their web equivalents, so one code path
 * works in the preview and in the installed app. Desktop-only capabilities
 * report `unsupported`; the app hides those controls.
 *
 * The desktop shell injects `window.__AH_DESKTOP__` (see
 * `builder/shell/electron/preload.js`). This module is the only SDK code that
 * reads it; app code never touches Electron or `window.__AH_DESKTOP__`.
 */

export type DesktopPlatform = 'win32' | 'darwin' | 'linux' | 'web';

export interface DesktopFile {
	name: string;
	mime: string;
	size: number;
	data: ArrayBuffer;
}

export interface DesktopInfo {
	available: boolean;
	apiVersion: number;
	shellVersion: string;
	platform: DesktopPlatform;
	arch: string;
	appId: string;
	origin: string;
	displayName: string;
	content: 'live' | 'bundle' | 'web';
	hasDesktopCode: boolean;
	appIpc: boolean;
	capabilities: readonly string[];
}

interface BridgeResult<T> {
	ok: boolean;
	value?: T;
	error?: { code: string; message: string };
}

interface RawBridge extends DesktopInfo {
	call<T = unknown>(capability: string, args?: unknown): Promise<BridgeResult<T>>;
	on(event: string, handler: (payload: unknown) => void): () => void;
	app: {
		invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>;
		on(channel: string, handler: (...args: unknown[]) => void): () => void;
	};
}

export class DesktopError extends Error {
	readonly code: string;
	readonly capability: string;

	constructor(code: string, message: string, capability = '') {
		super(message);
		this.name = 'DesktopError';
		this.code = code;
		this.capability = capability;
	}
}

function raw(): RawBridge | null {
	if (typeof window === 'undefined') return null;
	const bridge = (window as unknown as { __AH_DESKTOP__?: RawBridge }).__AH_DESKTOP__;
	return bridge && bridge.available ? bridge : null;
}

function info(): DesktopInfo {
	const bridge = raw();
	if (bridge) {
		return {
			available: true,
			apiVersion: Number(bridge.apiVersion) || 1,
			shellVersion: String(bridge.shellVersion || 'electron-1'),
			platform: bridge.platform,
			arch: String(bridge.arch || ''),
			appId: String(bridge.appId || ''),
			origin: String(bridge.origin || ''),
			displayName: String(bridge.displayName || ''),
			content: bridge.content,
			hasDesktopCode: Boolean(bridge.hasDesktopCode),
			appIpc: Boolean(bridge.appIpc),
			capabilities: Array.isArray(bridge.capabilities) ? bridge.capabilities : []
		};
	}
	return {
		available: false,
		apiVersion: 0,
		shellVersion: '',
		platform: 'web',
		arch: '',
		appId: '',
		origin: '',
		displayName: '',
		content: 'web',
		hasDesktopCode: false,
		appIpc: false,
		capabilities: []
	};
}

async function call<T = unknown>(capability: string, args?: unknown): Promise<T> {
	const bridge = raw();
	if (!bridge) {
		throw new DesktopError('unsupported', 'This capability needs the desktop app.', capability);
	}
	const result = await bridge.call<T>(capability, args);
	if (!result || result.ok !== true) {
		const code = result?.error?.code || 'internal';
		const message = result?.error?.message || 'The desktop action failed.';
		throw new DesktopError(code, message, capability);
	}
	return result.value as T;
}

function on(event: string, handler: (payload: unknown) => void): () => void {
	const bridge = raw();
	if (!bridge) return () => {};
	return bridge.on(event, handler);
}

function toArrayBuffer(value: unknown): ArrayBuffer {
	if (value instanceof ArrayBuffer) return value;
	if (ArrayBuffer.isView(value)) {
		return value.buffer.slice(
			value.byteOffset,
			value.byteOffset + value.byteLength
		) as ArrayBuffer;
	}
	return new ArrayBuffer(0);
}

function download(name: string, mime: string, data: Blob | ArrayBuffer | string): void {
	const blob =
		data instanceof Blob
			? data
			: new Blob([data as ArrayBuffer | string], { type: mime || 'application/octet-stream' });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = name || 'file';
	link.rel = 'noopener';
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function pickFile(accept: string[] = [], multiple = false): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.multiple = multiple;
		if (accept.length) input.accept = accept.join(',');
		input.style.display = 'none';
		document.body.appendChild(input);
		let settled = false;
		const finish = (files: File[]) => {
			if (settled) return;
			settled = true;
			input.remove();
			resolve(files);
		};
		input.addEventListener('change', () => finish(Array.from(input.files || [])));
		input.addEventListener('cancel', () => finish([]));
		input.click();
	});
}

async function webFilesSave(input: {
	name: string;
	mime?: string;
	data: Blob | ArrayBuffer | string;
}): Promise<{ canceled: boolean; via: 'web' }> {
	download(input.name, input.mime || '', input.data);
	return { canceled: false, via: 'web' };
}

async function webFilesOpen(options?: {
	accept?: string[];
	multiple?: boolean;
}): Promise<{ canceled: boolean; via: 'web'; files: DesktopFile[] }> {
	const chosen = await pickFile(options?.accept, options?.multiple);
	if (!chosen.length) return { canceled: true, via: 'web', files: [] };
	const files: DesktopFile[] = [];
	for (const file of chosen) {
		files.push({
			name: file.name,
			mime: file.type || 'application/octet-stream',
			size: file.size,
			data: await file.arrayBuffer()
		});
	}
	return { canceled: false, via: 'web', files };
}

const files = {
	async save(input: {
		name: string;
		mime?: string;
		data: Blob | ArrayBuffer | string;
	}): Promise<{ canceled: boolean; via: 'desktop' | 'web'; path?: string }> {
		if (!raw()) return webFilesSave(input);
		const data =
			input.data instanceof Blob ? await input.data.arrayBuffer() : input.data;
		return call('files.save', { name: input.name, mime: input.mime || '', data });
	},

	async open(options?: {
		accept?: string[];
		multiple?: boolean;
	}): Promise<{ canceled: boolean; via: 'desktop' | 'web'; files: DesktopFile[] }> {
		if (!raw()) return webFilesOpen(options);
		const result = await call<{
			canceled: boolean;
			via: 'desktop';
			files: Array<{ name: string; mime: string; size: number; data: unknown }>;
		}>('files.open', options || {});
		return {
			canceled: result.canceled,
			via: 'desktop',
			files: (result.files || []).map((file) => ({
				name: file.name,
				mime: file.mime,
				size: file.size,
				data: toArrayBuffer(file.data)
			}))
		};
	}
};

const notifications = {
	async show(input: {
		title: string;
		body?: string;
	}): Promise<{ shown: boolean; via: 'desktop' | 'web' }> {
		if (!raw()) {
			if (typeof Notification === 'undefined') return { shown: false, via: 'web' };
			if (Notification.permission === 'default') await Notification.requestPermission();
			if (Notification.permission !== 'granted') return { shown: false, via: 'web' };
			new Notification(input.title, { body: input.body || '' });
			return { shown: true, via: 'web' };
		}
		return call('notifications.show', input);
	}
};

const app = {
	async setAutoStart(enabled: boolean): Promise<{ enabled: boolean; supported: boolean }> {
		if (!raw()) return { enabled: false, supported: false };
		return call('app.setAutoStart', { enabled });
	},

	async getAutoStart(): Promise<{ enabled: boolean; supported: boolean }> {
		if (!raw()) return { enabled: false, supported: false };
		return call('app.getAutoStart', {});
	},

	async invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
		const bridge = raw();
		if (!bridge) {
			throw new DesktopError('unsupported', 'This needs the app’s desktop code.', channel);
		}
		return bridge.app.invoke<T>(channel, ...args);
	},

	on(channel: string, handler: (...args: unknown[]) => void): () => void {
		const bridge = raw();
		if (!bridge) return () => {};
		return bridge.app.on(channel, handler);
	}
};

const windowControls = {
	async setTitle(title: string): Promise<{ via: 'desktop' | 'web' }> {
		if (!raw()) {
			if (typeof document !== 'undefined') document.title = title;
			return { via: 'web' };
		}
		await call('window.setTitle', { title });
		return { via: 'desktop' };
	}
};

const shell = {
	async openExternal(url: string): Promise<{ opened: boolean; via: 'desktop' | 'web' }> {
		if (!/^https:\/\//i.test(url)) {
			throw new DesktopError('denied', 'Only https links are allowed.', 'shell.openExternal');
		}
		if (!raw()) {
			if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
			return { opened: true, via: 'web' };
		}
		await call('shell.openExternal', { url });
		return { opened: true, via: 'desktop' };
	}
};

export const desktop = {
	...info(),
	files,
	notifications,
	app,
	window: windowControls,
	shell,
	call,
	on
};

/** Re-read the runtime info after the bridge has loaded (rarely needed). */
export function desktopInfo(): DesktopInfo {
	return info();
}
