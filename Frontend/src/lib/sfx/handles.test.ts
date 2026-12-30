import { describe, expect, it } from 'vitest';
import type { Point, SfxStyle } from '$lib/stores/EditorTypes';
import {
	frameOf,
	moveLetter,
	pullCorner,
	pullEnd,
	pullMiddle,
	pullTip,
	resizeLetter,
	turnLetter,
	type Pulled
} from './handles';
import { layoutSfx, type SfxShape } from './layout';
import { changeOf, changesFor, withLetter } from './letters';

const STYLE: SfxStyle = {
	fill: 'solid',
	tone: 0,
	dotPitch: 0,
	outline: 0,
	edge: 2,
	stroke: 6,
	roughness: 0,
	tilt: 0,
	vertical: false,
	spine: [
		{ x: 0, y: 20, size: 40 },
		{ x: 100, y: 50, size: 40 },
		{ x: 200, y: 20, size: 40 }
	]
};
const down: Partial<SfxStyle> = {
	vertical: true,
	spine: [
		{ x: 20, y: 0, size: 40 },
		{ x: 45, y: 200, size: 40 }
	]
};
const STYLES: [string, Partial<SfxStyle>][] = [
	['on a curve', {}],
	['level', { arrange: 'across' }],
	['turned', { arrange: 'rotated', turn: 25 }],
	['stacked', { ...down, arrange: 'stacked' }],
	['shaped before', { turn: -170, curve: 0.4, stretch: 1.3, grow: -0.3, scale: 0.8, spacing: 0.2 }]
];

const placing = (text: string) => (style: SfxStyle) =>
	layoutSfx(
		text.split('\n').map((line) => [...line].map((char) => ({ char, ratio: 0.8 }))),
		style,
		1
	);
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe.each(STYLES)('the handles of a word that is %s', (_, changes) => {
	describe.each(['CRASH', 'GLANCE\nAWAY', 'A'])('%j', (text) => {
		const style: SfxStyle = { ...STYLE, ...changes };
		const place = placing(text);
		const before = place(style)!;
		/** How far a point of the word goes, with what `pulled` adds. */
		const goes = (pulled: Pulled, pointOf: (shape: SfxShape) => Point): Point => {
			const [from, to] = [pointOf(before), pointOf(place({ ...style, ...pulled.style })!)];
			return { x: to.x + pulled.move.x - from.x, y: to.y + pulled.move.y - from.y };
		};
		const none = { x: 0, y: 0 };

		it('has an end that follows the pointer while the start stays', () => {
			const by = { x: 12, y: -18 };
			const pulled = pullEnd(style, place, 'end', by);
			expect(far(goes(pulled, (s) => s.start), none)).toBeLessThan(0.01);
			expect(far(goes(pulled, (s) => s.end), by)).toBeLessThan(0.5);
			expect(Math.abs(pulled.style.turn!)).toBeLessThanOrEqual(180);
		});

		it('has a start that follows the pointer while the end stays', () => {
			const by = { x: -9, y: 7 };
			const pulled = pullEnd(style, place, 'start', by);
			expect(far(goes(pulled, (s) => s.end), none)).toBeLessThan(0.01);
			expect(far(goes(pulled, (s) => s.start), by)).toBeLessThan(0.5);
		});

		it.each([0, 1, 2, 3])('has a corner %i that resizes it from the opposite one', (corner) => {
			const cornerOf = (at: number) => (s: SfxShape) => frameOf(s.letters, s.angle)[at];
			const [from, fixed] = [cornerOf(corner)(before), cornerOf((corner + 2) % 4)(before)];
			const by = { x: (from.x - fixed.x) / 4, y: (from.y - fixed.y) / 4 };
			const pulled = pullCorner(style, place, corner, by);
			expect(pulled.style.scale).toBeCloseTo((style.scale ?? 1) * 1.25);
			expect(far(goes(pulled, cornerOf((corner + 2) % 4)), none)).toBeLessThan(0.01);
			expect(far(goes(pulled, cornerOf(corner)), by)).toBeLessThan(0.5);
		});

		it('has a tip that makes the end larger', () => {
			const up = { x: before.tip.x - before.end.x, y: before.tip.y - before.end.y };
			const by = { x: up.x / 5, y: up.y / 5 };
			const pulled = pullTip(style, place, by);
			expect(pulled.style.grow).toBeGreaterThan(style.grow ?? 0);
			expect(far(goes(pulled, (s) => s.tip), by)).toBeLessThan(0.5);
			expect(far(goes(pulled, (s) => s.start), none)).toBeLessThan(0.5);
		});

		it('stays as it is when a handle is only touched', () => {
			for (const pulled of [
				pullEnd(style, place, 'end', none),
				pullMiddle(style, place, none),
				pullTip(style, place, none),
				pullCorner(style, place, 0, none)
			]) {
				const after = place({ ...style, ...pulled.style })!;
				after.letters.forEach((p, i) => expect(far(p, before.letters[i])).toBeLessThan(0.01));
			}
		});

		if (text === 'A') return;
		it('has a middle that bends it while the ends stay', () => {
			const line = { x: before.end.x - before.start.x, y: before.end.y - before.start.y };
			const by = { x: -line.y * 0.06, y: line.x * 0.06 };
			const pulled = pullMiddle(style, place, by);
			expect(pulled.style.curve).not.toBe(style.curve ?? 0);
			expect(far(goes(pulled, (s) => s.start), none)).toBeLessThan(0.5);
			expect(far(goes(pulled, (s) => s.end), none)).toBeLessThan(0.5);
			// Its middle follows across the word; along it, there is nowhere to go.
			const moved = goes(pulled, (s) => s.middle);
			const across = (moved.x * by.x + moved.y * by.y) / Math.hypot(by.x, by.y);
			expect(across).toBeCloseTo(Math.hypot(by.x, by.y), 1);
		});
	});
});

describe('handles', () => {
	it('stop at their limits', () => {
		const place = placing('CRASH');
		expect(pullCorner(STYLE, place, 2, { x: -900, y: -900 }).style.scale).toBe(0.2);
		expect(pullEnd(STYLE, place, 'end', { x: 9000, y: 0 }).style.stretch).toBe(4);
		expect(pullTip(STYLE, place, { x: 0, y: -900 }).style.grow).toBe(0.8);
		expect(Math.abs(pullMiddle(STYLE, place, { x: 0, y: 900 }).style.curve!)).toBe(1);
	});

	it('make letters larger towards the end, and keep the length', () => {
		const at = (grow: number) => placing('CRASH')({ ...STYLE, arrange: 'across', grow })!;
		const [even, growing] = [at(0), at(0.5)];
		expect(growing.letters[4].width / growing.letters[0].width).toBeGreaterThan(2);
		expect(far(growing.start, growing.end)).toBeCloseTo(far(even.start, even.end));
	});
});

describe('single letters', () => {
	const word = [...'CRASH'];

	it('move with the pointer in a word that is turned and resized', () => {
		const style = { ...STYLE, turn: 40, scale: 1.5, curve: 0.3 };
		const place = placing('CRASH');
		const by = { x: 10, y: 25 };
		const change = moveLetter(changeOf(style, word, 1), style, by);
		const moved = place({ ...style, ...withLetter(style, word, 1, change) })!;
		place(style)!.letters.forEach((p, i) => {
			const q = moved.letters[i];
			expect(q.x - p.x).toBeCloseTo(i === 1 ? by.x : 0);
			expect(q.y - p.y).toBeCloseTo(i === 1 ? by.y : 0);
		});
	});

	it('can be resized and turned', () => {
		const letter = { x: 0, y: 0, turn: 170, scale: 1 };
		expect(resizeLetter(letter, { x: 10, y: 10 }, { x: 20, y: 20 }).scale).toBe(2);
		expect(turnLetter(letter, { x: 0, y: -10 }, { x: 10, y: 0 }).turn).toBeCloseTo(-100);
		const style = withLetter(STYLE, word, 2, { turn: 90, scale: 2 });
		const [before, after] = [STYLE, { ...STYLE, ...style }].map(
			(s) => placing('CRASH')(s)!.letters[2]
		);
		expect(after.height).toBeCloseTo(2 * before.height);
		expect(after.angle - before.angle).toBeCloseTo(Math.PI / 2);
	});

	it('keep their changes while the word is edited around them', () => {
		const style = withLetter(STYLE, word, 3, { x: 7 });
		const placeIn = (text: string) => changesFor(style, [...text]).map((c) => c.at);
		expect(placeIn('CRASH')).toEqual([3]);
		expect(placeIn('Crash')).toEqual([3]);
		expect(placeIn('CRASHHH!')).toEqual([3]);
		expect(placeIn('KA-CRASH')).toEqual([6]);
		expect(placeIn('CRAAASH')).toEqual([5]);
		expect(placeIn('CRACK')).toEqual([]);
		expect(placeIn('')).toEqual([]);
	});

	it('can be put back', () => {
		const one = withLetter(STYLE, word, 3, { x: 7 });
		const two = withLetter(one, word, 0, { turn: 5 });
		expect(changesFor(two, word)).toHaveLength(2);
		expect(changeOf(withLetter(two, word, 0, { x: 1 }), word, 0)).toMatchObject({ x: 1, turn: 5 });
		expect(changesFor(withLetter(two, word, 3, null), word).map((c) => c.at)).toEqual([0]);
		expect(withLetter(one, word, 3, null)).toEqual({ letters: null });
	});
});
