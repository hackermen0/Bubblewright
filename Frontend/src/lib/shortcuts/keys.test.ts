import { describe, expect, it } from 'vitest';
import {
	changesIn,
	fromFile,
	isPressed,
	keyNames,
	keysOf,
	ownerOf,
	refusalOf,
	SHORTCUT_GROUPS,
	toFile,
	withDefaults
} from './keys';

const press = (key: string, held: string[] = [], code = '') =>
	keysOf({
		key,
		code,
		ctrlKey: held.includes('Ctrl'),
		altKey: held.includes('Alt'),
		shiftKey: held.includes('Shift'),
		metaKey: false,
		getModifierState: (name: string) => held.includes(name)
	});

describe('keysOf', () => {
	it('writes keys the same way however they are typed', () => {
		expect(press('v')).toBe('V');
		expect(press('V', ['Shift'])).toBe('Shift+V');
		expect(press('z', ['Ctrl'])).toBe('Ctrl+Z');
		expect(press('Z', ['Ctrl', 'Shift'])).toBe('Ctrl+Shift+Z');
		expect(press('F2', ['Shift'])).toBe('Shift+F2');
	});

	it('waits until more than Ctrl, Alt or Shift is pressed', () => {
		expect(press('Control', ['Ctrl'])).toBeNull();
		expect(press('Shift', ['Shift'])).toBeNull();
	});

	it('takes signs as they are, also when a keyboard needs Shift or AltGr for them', () => {
		expect(press('?', ['Shift'])).toBe('?');
		expect(press('[', ['Ctrl', 'Alt', 'AltGraph'])).toBe('[');
	});

	it('works with keyboards for other scripts', () => {
		expect(press('м', [], 'KeyV')).toBe('V');
		expect(press('я', ['Ctrl'], 'KeyZ')).toBe('Ctrl+Z');
	});
});

describe('keyNames', () => {
	it('names the keys of a Mac', () => {
		expect(keyNames('Ctrl+Alt+Z', true)).toBe('Cmd+Option+Z');
		expect(keyNames('Shift+E', true)).toBe('Shift+E');
		expect(keyNames('Ctrl+Z', false)).toBe('Ctrl+Z');
	});
});

describe('the defaults', () => {
	const all = withDefaults({});

	it('are all allowed, and none is used twice', () => {
		for (const { id, keys } of SHORTCUT_GROUPS.flatMap((g) => [...g.shortcuts])) {
			expect(refusalOf(keys)).toBeNull();
			expect(all[id]).toBe(keys);
		}
	});

	it('redo with Ctrl+Shift+Z too, unless something else has it', () => {
		expect(isPressed(all, 'everywhere.redo', 'Ctrl+Shift+Z')).toBe(true);
		const taken = withDefaults({ 'detection.edit': 'Ctrl+Shift+Z' });
		expect(isPressed(taken, 'everywhere.redo', 'Ctrl+Shift+Z')).toBe(false);
	});
});

it('refuses keys that something else needs', () => {
	for (const keys of ['Tab', 'Escape', 'Shift+Enter', 'Delete', 'Ctrl+W', 'Ctrl+Shift+T', 'F5'])
		expect(refusalOf(keys), keys).not.toBeNull();
	for (const keys of ['Q', '[', 'Ctrl++', 'Alt+1', 'F2', 'É', 'Shift+ArrowUp'])
		expect(refusalOf(keys), keys).toBeNull();
});

describe('keys that are taken', () => {
	it('matter only where both shortcuts work', () => {
		const all = withDefaults({});
		expect(ownerOf(all, 'V', 'detection.edit')).toBe('detection.drag');
		expect(ownerOf(all, 'V', 'redrawing.pan')).toBeUndefined();
		expect(ownerOf(all, 'V', 'everywhere.undo')).toBe('detection.drag');
		expect(ownerOf(all, 'V', 'detection.drag')).toBeUndefined();
	});

	it('go to what the user chose, not to a default', () => {
		const all = withDefaults({ 'detection.edit': 'V' });
		expect([all['detection.edit'], all['detection.drag']]).toEqual(['V', null]);
	});
});

describe('saving', () => {
	it('keeps only what was changed, also shortcuts that were removed', () => {
		const all = withDefaults({ 'detection.edit': 'Q', 'typesetting.split': null });
		const changes = changesIn(all);
		expect(changes).toEqual({ 'detection.edit': 'Q', 'typesetting.split': null });
		expect(withDefaults(changes)).toEqual(all);
	});

	it('writes a file that gives the same shortcuts again', () => {
		const all = withDefaults({ 'detection.edit': 'Q', 'typesetting.split': null });
		expect(fromFile(toFile(all))).toEqual(all);
	});

	it('leaves out what makes no sense in a file', () => {
		const shortcuts = { 'detection.edit': 5, 'detection.drag': 'Ctrl+W', 'made.up': 'Q' };
		const file = JSON.stringify({ kind: 'bubblewright-shortcuts', version: 1, shortcuts });
		expect(fromFile(file)).toEqual(withDefaults({}));
	});

	it('does not take other files', () => {
		for (const text of ['nonsense', '[]', 'null', '{"shortcuts": {"detection.edit": "Q"}}'])
			expect(() => fromFile(text), text).toThrow();
	});
});
