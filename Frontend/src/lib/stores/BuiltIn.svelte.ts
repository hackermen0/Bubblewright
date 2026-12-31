/** The models of the built-in translator: which there are, and how far a download is. */
import { request } from './TranslationSettings';
import { secondsLeft, type Sample } from './ModelSetup.svelte';
import { toasts } from './Toasts.svelte';
import { translators } from './Translators.svelte';

const CHECK_MS = 1000;
const SPEED_WINDOW_MS = 30_000;

export interface Download {
	state: 'ready' | 'downloading' | 'checking' | 'failed' | 'missing';
	/** Why it failed, for the user to read. */
	problem: string;
	/** In bytes. */
	done: number;
	total: number;
}

export interface BuiltInModel extends Download {
	id: string;
	name: string;
	about: string;
	/** What it takes while it works, in bytes. */
	memory: number;
	is_tested: boolean;
}

export interface BuiltInModels {
	/** False on Macs with an Intel processor. */
	works_here: boolean;
	models: BuiltInModel[];
	/** What the user's own model still needs: only the program that runs it. */
	own: (Download & { sees_images: boolean }) | null;
	memory: { total: number; free: number } | null;
	folder: string;
}

const isOnItsWay = ({ state }: Download) => state === 'downloading' || state === 'checking';

class BuiltIn {
	info = $state<BuiltInModels | null>(null);
	private samples = $state<Sample[]>([]);
	private timer: ReturnType<typeof setTimeout> | undefined;

	/** Whether something is being downloaded. Only one thing at a time is. */
	get isDownloading() {
		return Boolean(this.info && downloads(this.info).some(isOnItsWay));
	}

	/** Null until the speed is known. */
	secondsLeft(total: number) {
		return secondsLeft(this.samples, total);
	}

	/** Looks how far it is, and goes on looking while something is on its way. */
	async load(): Promise<void> {
		try {
			this.update(await call('GET'));
		} catch (error) {
			console.error('Could not look for the built-in models:', error);
		}
		this.follow();
	}

	async download(id: string) {
		this.samples = [];
		this.update(await call('POST', `/${id}/download`));
		this.follow();
	}

	async stop(id: string) {
		this.update(await call('DELETE', `/${id}/download`));
	}

	async remove(id: string) {
		this.update(await call('DELETE', `/${id}`));
	}

	private follow() {
		clearTimeout(this.timer);
		if (this.isDownloading) this.timer = setTimeout(() => this.load(), CHECK_MS);
	}

	private update(info: BuiltInModels) {
		const before = this.info?.models.find(isOnItsWay);
		this.info = info;
		const now = Date.now();
		const done = downloads(info).find(isOnItsWay)?.done;
		if (done !== undefined) {
			const recent = this.samples.filter(({ at }) => now - at < SPEED_WINDOW_MS);
			this.samples = [...recent, { at: now, done }];
		}
		const after = info.models.find(({ id }) => id === before?.id);
		if (after?.state === 'ready') {
			translators.load();
			toasts.success(`${after.name} is ready to translate.`);
		} else if (after?.state === 'failed' && !translators.isOpen) {
			toasts.error(`${after.name} was not downloaded. ${after.problem}`);
		}
	}
}

const downloads = ({ models, own }: BuiltInModels): Download[] => (own ? [...models, own] : models);

const call = (method: string, path = '') => request<BuiltInModels>(method, `/built-in${path}`);

/** Such as "7.2 GB" or "31 MB". */
export const size = (bytes: number) =>
	bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;

export const builtIn = new BuiltIn();
