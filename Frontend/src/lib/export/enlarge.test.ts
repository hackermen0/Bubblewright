import { describe, expect, it } from 'vitest';
import { DEFAULT_TYPESET_STYLE } from '$lib/stores/EditorTypes';
import { scaledLettering, scaledSfx, scaledStyle } from './enlarge';
import { textOf } from './psdText';

const lettering = {
	fontSize: 20,
	pieces: [
		{ text: 'Wait', x: 50, y: 30 },
		{ text: 'for me!', x: 50, y: 54 }
	],
	box: { x: 20, y: 10, width: 60, height: 48 },
	turn: { x: 50, y: 34, angle: 0.2 }
};

describe('lettering at twice the size', () => {
	it('keeps its lines, and everything is twice as far and as large', () => {
		const larger = scaledLettering(lettering, 2);
		expect(larger.pieces.map((p) => p.text)).toEqual(['Wait', 'for me!']);
		expect(larger.pieces[1]).toMatchObject({ x: 100, y: 108 });
		expect(larger.turn).toEqual({ x: 100, y: 68, angle: 0.2 });
		expect(larger).toMatchObject({ fontSize: 40, box: { x: 40, y: 20, width: 120, height: 96 } });
	});

	it('is the same text in Photoshop, at twice the size', () => {
		const style = { ...DEFAULT_TYPESET_STYLE, fontFamily: 'Comic Neue', letterSpacing: 1 };
		const [small, large] = [1, 2].map((scale) =>
			textOf({ style: scaledStyle(style, scale), lettering: scaledLettering(lettering, scale) })
		);
		expect(large.text).toBe(small.text);
		expect(large.style!.fontSize).toBe(2 * small.style!.fontSize!);
		expect(large.style!.leading).toBeCloseTo(2 * small.style!.leading!);
		// Tracking is relative to the size of the letters
		expect(large.style!.tracking).toBe(small.style!.tracking);
		expect(large.transform!.slice(4)).toEqual(small.transform!.slice(4).map((n) => 2 * n));
	});

	it('widens borders, also those without a width of their own', () => {
		const { outlineWidth: _, ...style } = DEFAULT_TYPESET_STYLE;
		expect(scaledStyle(style, 2).outlineWidth).toBe(4);
		expect(scaledStyle({ ...style, outlineWidth: 3 }, 2).outlineWidth).toBe(6);
	});

	it('leaves the angle and stretch of sound effects alone', () => {
		const letters = { text: 'BAM', stretch: 0.8, angle: 0.3 };
		const lengths = { fontSize: 30, spacing: 2, leading: 33, x: 10, y: 20 };
		expect(scaledSfx({ ...letters, ...lengths }, 2)).toEqual({
			...letters,
			fontSize: 60,
			spacing: 4,
			leading: 66,
			x: 20,
			y: 40
		});
	});
});
