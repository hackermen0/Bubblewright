/** The keyboard shortcuts of the user. They belong to this computer, not to a chapter. */
import {
	changesIn,
	fromFile,
	isPressed,
	keyNames,
	keysOf,
	ownerOf,
	toFile,
	withDefaults,
	type Keys,
	type ShortcutId
} from '$lib/shortcuts/keys';

const STORAGE_KEY = 'shortcuts';
const TEXT_INPUTS =
	'textarea, [contenteditable], input:not([type=range], [type=checkbox], [type=radio], [type=color])';

class Shortcuts {
	keys = $state<Keys>(withDefaults({}));
	hasChanges = $derived(Object.keys(changesIn(this.keys)).length > 0);
	/** While a mouse button is held, a stroke or a drag is going on that keys must not disturb. */
	private isMouseDown = false;

	constructor() {
		if (typeof window === 'undefined') return;
		try {
			const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
			this.keys = withDefaults(saved ?? {});
		} catch (error) {
			console.error('The saved shortcuts could not be read:', error);
		}
		const note = (e: PointerEvent) => (this.isMouseDown = e.buttons !== 0);
		for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
			window.addEventListener(type, note, true);
		}
	}

	/** Whether this key press is for this shortcut. */
	matches(e: KeyboardEvent, id: ShortcutId): boolean {
		if (e.defaultPrevented || e.isComposing || this.isMouseDown) return false;
		const keys = keysOf(e);
		if (!keys || !isPressed(this.keys, id, keys)) return false;
		if (document.querySelector('[aria-modal=true]')) return false;
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest(TEXT_INPUTS)) return false;
		// A letter chooses from a list
		return !(target?.closest('select') && keys.length === 1);
	}

	/** A name with its keys, for the note at a button. */
	label(name: string, id: ShortcutId): string {
		const keys = this.keys[id];
		return keys ? `${name} (${keyNames(keys)})` : name;
	}

	/** Gives a shortcut other keys, or none. Returns the shortcut that had them until now. */
	set(id: ShortcutId, keys: string | null): ShortcutId | undefined {
		const owner = keys ? ownerOf(this.keys, keys, id) : undefined;
		if (owner) this.keys[owner] = null;
		this.keys[id] = keys;
		this.save();
		return owner;
	}

	reset() {
		this.keys = withDefaults({});
		this.save();
	}

	exported(): string {
		return toFile(this.keys);
	}

	/** Replaces all shortcuts with those of an exported file. Throws if it is something else. */
	import(text: string) {
		this.keys = fromFile(text);
		this.save();
	}

	private save() {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(changesIn(this.keys)));
	}
}

export const shortcuts = new Shortcuts();
