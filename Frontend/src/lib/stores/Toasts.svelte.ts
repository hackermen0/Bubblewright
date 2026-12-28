/** Short messages in a corner of the window, from anywhere in the app. See Toaster.svelte. */

export type ToastKind = 'error' | 'success' | 'info';

export interface ToastAction {
	label: string;
	run: () => void;
}

export interface Toast {
	/** A message that is still open is not shown twice. */
	id: string;
	kind: ToastKind;
	text: string;
	action?: ToastAction;
	/** How often it was shown since it opened. */
	times: number;
}

interface Options {
	/** Messages with the same id replace each other. Without one, only equal messages do. */
	id?: string;
	action?: ToastAction;
}

const MOST = 4;

class Toasts {
	/** The newest is first. */
	list = $state<Toast[]>([]);

	/** Something went wrong. It stays until the user closes it. */
	error = (text: string, options?: Options) => this.show('error', text, options);
	/** Something is done that the user may not have been watching. */
	success = (text: string, options?: Options) => this.show('success', text, options);
	/** Something the user should know, though nothing went wrong. */
	info = (text: string, options?: Options) => this.show('info', text, options);

	close(id: string) {
		this.list = this.list.filter((toast) => toast.id !== id);
	}

	private show(kind: ToastKind, text: string, { id = `${kind}: ${text}`, action }: Options = {}) {
		const open = this.list.find((toast) => toast.id === id);
		if (open) {
			Object.assign(open, { kind, text, action, times: open.times + 1 });
			return;
		}
		if (this.list.length === MOST) {
			// Errors that nobody closed yet are the last to go
			const oldest = this.list.findLast((toast) => toast.kind !== 'error') ?? this.list[MOST - 1];
			this.close(oldest.id);
		}
		this.list = [{ id, kind, text, action, times: 1 }, ...this.list];
	}
}

/** How long a message stays, in milliseconds, or null until it is closed. */
export function timeFor({ kind, text }: Pick<Toast, 'kind' | 'text'>): number | null {
	return kind === 'error' ? null : Math.max(5000, 2000 + 65 * text.length);
}

export const toasts = new Toasts();
