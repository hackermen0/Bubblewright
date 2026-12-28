import { describe, expect, it } from 'vitest';
import { sfxText } from './asText';
import type { PlacedLetter } from './layout';

const letter = (char: string, x: number, y: number, more = {}): PlacedLetter => ({
	char,
	ratio: 0.5,
	x,
	y,
	width: 10,
	height: 20,
	angle: 0,
	...more
});

describe('sfxText', () => {
	it('measures a level word', () => {
		const word = [letter('P', 100, 50), letter('O', 112, 50), letter('W', 124, 50)];
		expect(sfxText(word, [3], 0.8)).toMatchObject({
			text: 'POW',
			fontSize: 25,
			stretch: 1,
			spacing: 2,
			angle: 0,
			x: 112,
			y: 60 // half a capital below the middle
		});
	});

	it('writes letters that stand below each other on lines of their own', () => {
		const stack = [letter('P', 100, 50), letter('O', 100, 75), letter('W', 100, 100)];
		const text = sfxText(stack, [3], 0.8);
		expect(text).toMatchObject({ text: 'P\nO\nW', leading: 25, spacing: 0, x: 100, y: 60 });
	});

	it('keeps dots together at the end of such a word', () => {
		const word = [letter('H', 100, 50), ...[70, 80, 90].map((y) => letter('.', 100, y))];
		expect(sfxText(word, [4], 0.8)).toMatchObject({ text: 'H\n...', leading: 30, y: 60 });
	});

	it('keeps the lines of a sound effect', () => {
		const lines = [letter('H', 95, 50), letter('A', 105, 50), letter('!', 100, 74)];
		expect(sfxText(lines, [2, 1], 0.8)).toMatchObject({ text: 'HA\n!', leading: 24, x: 100 });
	});

	it('turns with the word', () => {
		const angle = Math.PI / 2;
		const down = [letter('G', 50, 10, { angle }), letter('O', 50, 20, { angle })];
		const text = sfxText(down, [2], 0.8);
		expect(text.text).toBe('GO');
		expect(text.angle).toBeCloseTo(angle);
		// The baseline of a word that runs down is on its left.
		expect([text.x, text.y].map(Math.round)).toEqual([40, 15]);
	});
});
