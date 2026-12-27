import { describe, expect, it } from 'vitest';
import { DEFAULT_TYPESET_STYLE, type TypesetStyle } from '$lib/stores/EditorTypes';
import { textOf } from './psd';

const lettering = {
	fontSize: 20,
	box: { x: 100, y: 200, width: 80, height: 48 },
	pieces: [
		{ text: "LET'S", x: 110, y: 218 },
		{ text: 'GO!', x: 122, y: 242 }
	]
};
const style: TypesetStyle = { ...DEFAULT_TYPESET_STYLE, fontFamily: 'Comic Neue' };

describe('textOf', () => {
	it('keeps lines, sizes and spacing', () => {
		const text = textOf({ style: { ...style, letterSpacing: 1, lineHeight: 1.2 }, lettering });
		expect(text.text).toBe("LET'S\nGO!");
		expect(text.style).toMatchObject({
			font: { name: 'ComicNeue-Regular' },
			fontSize: 20,
			leading: 24,
			tracking: 50,
			autoLeading: false
		});
		expect(text.transform).toEqual([1, 0, 0, 1, 140, 218]);
		expect(text.paragraphStyle).toEqual({ justification: 'center' });
	});

	it('starts aligned text at its edge', () => {
		const at = (textAlign: TypesetStyle['textAlign']) =>
			textOf({ style: { ...style, textAlign, letterSpacing: 0 }, lettering }).transform![4];
		expect([at('left'), at('right')]).toEqual([110, 180]);
	});

	it('uses the file of the font that is drawn', () => {
		const bold = textOf({ style: { ...style, fontWeight: 700, fontStyle: 'italic' }, lettering });
		expect(bold.style).toMatchObject({
			font: { name: 'ComicNeue-BoldItalic' },
			fauxBold: false,
			fauxItalic: false
		});
		const made = textOf({ style: { ...style, fontFamily: 'Bangers', fontWeight: 900 }, lettering });
		expect(made.style).toMatchObject({ font: { name: 'Bangers-Regular' }, fauxBold: true });
	});

	it('has the colour', () => {
		const { style: made } = textOf({ style: { ...style, fontColor: '#ff8000' }, lettering });
		expect(made!.fillColor).toEqual({ r: 255, g: 128, b: 0 });
	});
});
