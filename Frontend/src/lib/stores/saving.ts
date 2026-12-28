import { toasts } from './Toasts.svelte';

const NOT_SAVED = 'not saved';

/** What could not be saved yet. */
const waiting = new Map<string, () => Promise<unknown>>();

/**
 * Saves something in the background, and tells the user if that fails. `what` names the thing, so
 * that saving it again later replaces this try.
 */
export async function save(what: string, send: () => Promise<unknown>) {
	try {
		await send();
		waiting.delete(what);
		if (waiting.size === 0) toasts.close(NOT_SAVED);
	} catch (error) {
		console.error(`Failed to save ${what}:`, error);
		waiting.set(what, send);
		toasts.error('Your last changes are not saved. Check that the server is running.', {
			id: NOT_SAVED,
			action: { label: 'Save again', run: saveAgain }
		});
	}
}

async function saveAgain() {
	for (const [what, send] of [...waiting]) await save(what, send);
}
