/** Which keys choose which tool. Everything here is plain data, so it can be tested without a page. */

/** Those of one part of the editor. Only "everywhere" works together with the others. */
export const SHORTCUT_GROUPS = [
	{
		id: 'everywhere',
		name: 'Everywhere',
		shortcuts: [
			{ id: 'everywhere.undo', name: 'Undo', keys: 'Ctrl+Z' },
			{ id: 'everywhere.redo', name: 'Redo', keys: 'Ctrl+Y' }
		]
	},
	{
		id: 'detection',
		name: 'Detection',
		shortcuts: [
			{ id: 'detection.edit', name: 'Edit points', keys: 'A' },
			{ id: 'detection.drag', name: 'Move bubble', keys: 'V' },
			{ id: 'detection.create', name: 'Draw a speech bubble', keys: 'P' },
			{ id: 'detection.create-sfx', name: 'Draw a sound effect or other text', keys: 'S' },
			{ id: 'detection.delete', name: 'Delete bubble', keys: 'D' }
		]
	},
	{
		id: 'redrawing',
		name: 'Redrawing',
		shortcuts: [
			{ id: 'redrawing.pan', name: 'Hand', keys: 'H' },
			{ id: 'redrawing.eraser', name: 'Eraser', keys: 'E' },
			{ id: 'redrawing.magic-eraser', name: 'Magic eraser', keys: 'Shift+E' },
			{ id: 'redrawing.restore', name: 'Restore the original', keys: 'R' },
			{ id: 'redrawing.magic-restore', name: 'Magic restore', keys: 'Shift+R' },
			{ id: 'redrawing.heal', name: 'Heal', keys: 'J' },
			{ id: 'redrawing.clone', name: 'Clone stamp', keys: 'S' },
			{ id: 'redrawing.smaller', name: 'Smaller brush', keys: '[' },
			{ id: 'redrawing.larger', name: 'Larger brush', keys: ']' }
		]
	},
	{
		id: 'typesetting',
		name: 'Typesetting',
		shortcuts: [
			{ id: 'typesetting.select', name: 'Select bubble', keys: 'A' },
			{ id: 'typesetting.drag', name: 'Move text', keys: 'V' },
			{ id: 'typesetting.letters', name: 'Move single letters', keys: 'L' },
			{ id: 'typesetting.text', name: 'Add text box', keys: 'T' },
			{ id: 'typesetting.edit', name: 'Edit bubble outline', keys: 'P' },
			{ id: 'typesetting.delete', name: 'Delete bubble or text box', keys: 'D' },
			{ id: 'typesetting.split', name: 'Split bubble', keys: 'C' }
		]
	},
	{
		id: 'panels',
		name: 'Editing panels',
		shortcuts: [
			{ id: 'panels.edit', name: 'Edit panel', keys: 'A' },
			{ id: 'panels.draw', name: 'Draw panel', keys: 'P' },
			{ id: 'panels.cut', name: 'Cut panel', keys: 'C' },
			{ id: 'panels.delete', name: 'Delete panel', keys: 'D' }
		]
	}
] as const;

export type ShortcutId = (typeof SHORTCUT_GROUPS)[number]['shortcuts'][number]['id'];

/** The keys of each shortcut, or null if it has none. */
export type Keys = Record<ShortcutId, string | null>;

const ALL = SHORTCUT_GROUPS.flatMap((group): { id: ShortcutId; name: string; keys: string }[] => [
	...group.shortcuts
]);
const DEFAULTS = Object.fromEntries(ALL.map(({ id, keys }) => [id, keys])) as Keys;

export const nameOf = (id: ShortcutId) => ALL.find((shortcut) => shortcut.id === id)!.name;
export const groupNameOf = (id: ShortcutId) =>
	SHORTCUT_GROUPS.find((group) => group.id === id.split('.')[0])!.name;

/** Whether two shortcuts can be used at the same time, so that they need different keys. */
function meet(a: ShortcutId, b: ShortcutId): boolean {
	const [one, other] = [a.split('.')[0], b.split('.')[0]];
	return one === other || one === 'everywhere' || other === 'everywhere';
}

/** The other shortcut that already has these keys. */
export function ownerOf(all: Keys, keys: string, id: ShortcutId): ShortcutId | undefined {
	return ALL.map((s) => s.id).find(
		(other) => other !== id && all[other] === keys && meet(other, id)
	);
}

const MODIFIERS = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn'];
const UNKNOWN = ['Dead', 'Process', 'Unidentified'];

type KeyPress = Pick<
	KeyboardEvent,
	'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'getModifierState'
>;

/** What was pressed, like "Ctrl+Shift+Z", or null while only Ctrl, Alt or Shift is held. */
export function keysOf(e: KeyPress): string | null {
	if (MODIFIERS.includes(e.key) || UNKNOWN.includes(e.key)) return null;
	let key = e.key === ' ' ? 'Space' : e.key;
	// With a Russian or Greek layout, say, the Latin letter on the same key
	if (key.length === 1 && key > '~' && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
	if (key.length === 1) key = key.toUpperCase();

	// AltGr writes [ and ] on many keyboards, and says that Ctrl and Alt are held
	const isAltGr = e.getModifierState('AltGraph');
	// Shift is part of a sign like ?, but not of a letter
	const hasShift = e.shiftKey && (key.length > 1 || /[A-Z]/.test(key));
	return [
		(e.ctrlKey || e.metaKey) && !isAltGr && 'Ctrl',
		e.altKey && !isAltGr && 'Alt',
		hasShift && 'Shift',
		key
	]
		.filter(Boolean)
		.join('+');
}

/** The keys as the user's keyboard names them: Cmd does on a Mac what Ctrl does elsewhere. */
export function keyNames(
	keys: string,
	isMac = /^Mac/.test(globalThis.navigator?.platform ?? '')
): string {
	return isMac ? keys.replace(/^Ctrl\b/, 'Cmd').replace(/\bAlt\b/, 'Option') : keys;
}

const SHAPE = /^(Ctrl\+)?(Alt\+)?(Shift\+)?([^\sa-z]|[A-Z][A-Za-z0-9]+)$/;
const OF_THE_APP = /(^|\+)(Escape|Tab|Enter|Space|Backspace|Delete)$/;
const OF_THE_BROWSER =
	/^(Ctrl\+(Shift\+)?[WTNRIJ]|Ctrl\+[ACFLPVX]|(Ctrl\+|Shift\+)*F5|F1[12]|Alt\+(F4|ArrowLeft|ArrowRight|Home))$/;

/** Why these keys can't be used for a shortcut, or null if they can. */
export function refusalOf(keys: string): string | null {
	if (!SHAPE.test(keys)) return 'These keys can’t be used.';
	if (OF_THE_APP.test(keys)) return `${keyNames(keys)} is needed for buttons, windows and text.`;
	if (OF_THE_BROWSER.test(keys)) return `${keyNames(keys)} already does something in the browser.`;
	return null;
}

/** What the user chose, and the defaults for the rest where their keys are still free. */
export function withDefaults(chosen: Partial<Record<string, unknown>>): Keys {
	const all = Object.fromEntries(ALL.map(({ id }) => [id, null])) as Keys;
	const give = (id: ShortcutId, keys: unknown) => {
		if (typeof keys !== 'string' || refusalOf(keys) || ownerOf(all, keys, id)) return;
		all[id] = keys;
	};
	const isChosen = (id: ShortcutId) => {
		const keys = chosen[id];
		return keys === null || (typeof keys === 'string' && !refusalOf(keys));
	};
	for (const { id } of ALL) if (isChosen(id)) give(id, chosen[id]);
	for (const { id } of ALL) if (!isChosen(id)) give(id, DEFAULTS[id]);
	return all;
}

/** Only what differs from the defaults, so that new defaults reach everyone else. */
export function changesIn(all: Keys): Partial<Keys> {
	return Object.fromEntries(
		Object.entries(all).filter(([id, k]) => k !== DEFAULTS[id as ShortcutId])
	);
}

/** Ctrl+Shift+Z is redo as well, as in most programs, unless something else has it. */
export function isPressed(all: Keys, id: ShortcutId, keys: string): boolean {
	if (all[id] === keys) return true;
	return id === 'everywhere.redo' && keys === 'Ctrl+Shift+Z' && !Object.values(all).includes(keys);
}

const KIND = 'bubblewright-shortcuts';

export function toFile(all: Keys): string {
	return JSON.stringify({ kind: KIND, version: 1, shortcuts: all }, null, '\t');
}

/** Reads an exported file. Throws if it is something else. */
export function fromFile(text: string): Keys {
	const file = JSON.parse(text);
	const shortcuts = file?.shortcuts;
	if (
		file?.kind !== KIND ||
		typeof shortcuts !== 'object' ||
		!shortcuts ||
		Array.isArray(shortcuts)
	)
		throw new Error('This is not a file with shortcuts');
	return withDefaults(shortcuts);
}
