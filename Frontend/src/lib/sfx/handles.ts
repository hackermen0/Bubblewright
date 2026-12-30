/**
 * What pulling the handles of a sound effect does to its style.
 *
 * Every pull is worked out from where it started, with the word placed again to see where it
 * ends up. `move` is how far the word then has to go, so that its other side stays where it was.
 */
import type { Point, SfxLetterChange, SfxStyle } from '$lib/stores/EditorTypes';
import type { PlacedLetter, SfxShape } from './layout';

export const SCALES = [0.2, 4] as const;
export const STRETCHES = [0.3, 4] as const;
export const GROWTHS = [-0.8, 0.8] as const;
export const CURVES = [-1, 1] as const;
export const LETTER_SCALES = [0.2, 5] as const;

export interface Pulled {
	style: Partial<SfxStyle>;
	move: Point;
}
type Place = (style: SfxStyle) => SfxShape | null;

const within = (value: number, [least, most]: readonly [number, number]) =>
	Math.min(Math.max(value, least), most);
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const halfway = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const degrees = (radians: number) => (radians * 180) / Math.PI;

/** The same direction, from -180 to 180 degrees. */
export const level = (turn: number) => turn - 360 * Math.round(turn / 360);

/** A box around letters that is turned like this, clockwise from its top left corner. */
export function frameOf(letters: PlacedLetter[], angle: number, room = 0): Point[] {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const [across, down]: number[][] = [[], []];
	for (const { x, y, width, height, angle: own } of letters) {
		const [c, s] = [Math.abs(Math.cos(own - angle)), Math.abs(Math.sin(own - angle))];
		const [reachX, reachY] = [(width * c + height * s) / 2, (width * s + height * c) / 2];
		const [u, v] = [x * cos + y * sin, y * cos - x * sin];
		across.push(u - reachX, u + reachX);
		down.push(v - reachY, v + reachY);
	}
	const [left, right] = [Math.min(...across) - room, Math.max(...across) + room];
	const [top, bottom] = [Math.min(...down) - room, Math.max(...down) + room];
	return [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom]
	].map(([u, v]) => ({ x: u * cos - v * sin, y: u * sin + v * cos }));
}

/** A corner resizes the word, and the opposite corner stays. */
export function pullCorner(style: SfxStyle, place: Place, corner: number, by: Point): Pulled {
	const cornersOf = (shape: SfxShape) => frameOf(shape.letters, shape.angle);
	const before = cornersOf(place(style)!);
	const fixed = (corner + 2) % 4;
	const diagonal = minus(before[corner], before[fixed]);
	const share = 1 + dot(by, diagonal) / dot(diagonal, diagonal);
	const scale = within((style.scale ?? 1) * share, SCALES);
	const after = cornersOf(place({ ...style, scale })!);
	return { style: { scale }, move: minus(before[fixed], after[fixed]) };
}

/** An end turns and stretches the word, and the other end stays. */
export function pullEnd(style: SfxStyle, place: Place, end: 'start' | 'end', by: Point): Pulled {
	const other = end === 'end' ? 'start' : 'end';
	const before = place(style)!;
	const wanted = minus(plus(before[end], by), before[other]);
	const length = Math.hypot(wanted.x, wanted.y);
	let [turn, stretch] = [style.turn ?? 0, style.stretch ?? 1];
	let shape = before;
	// A bent word doesn't follow exactly, so it takes a few steps.
	for (let step = 0; step < 4 && length > 1; step++) {
		const now = minus(shape[end], shape[other]);
		turn += degrees(Math.atan2(wanted.y, wanted.x) - Math.atan2(now.y, now.x));
		stretch = within((stretch * length) / Math.hypot(now.x, now.y), STRETCHES);
		shape = place({ ...style, turn, stretch })!;
	}
	return { style: { turn: level(turn), stretch }, move: minus(before[other], shape[other]) };
}

/** The middle bends the word, and both ends stay. */
export function pullMiddle(style: SfxStyle, place: Place, by: Point): Pulled {
	const before = place(style)!;
	const line = minus(before.end, before.start);
	const length = Math.hypot(line.x, line.y);
	const across = { x: -line.y / length, y: line.x / length };
	const rise = (shape: SfxShape) =>
		dot(minus(shape.middle, halfway(shape.start, shape.end)), across);
	const now = style.curve ?? 0;
	const step = now > 0 ? -0.5 : 0.5;
	const perCurve = (rise(place({ ...style, curve: now + step })!) - rise(before)) / step;
	const curve = within(now + dot(by, across) / perCurve, CURVES);
	const after = place({ ...style, curve })!;
	const move = minus(halfway(before.start, before.end), halfway(after.start, after.end));
	return { style: { curve }, move };
}

/** The tip makes the end of the word larger and its start smaller, or the other way round. */
export function pullTip(style: SfxStyle, place: Place, by: Point): Pulled {
	const before = place(style)!;
	const now = style.grow ?? 0;
	const up = minus(before.tip, before.end);
	const size = Math.hypot(up.x, up.y);
	const grow = within(now + (dot(by, up) / size / size) * (1 + now), GROWTHS);
	const after = place({ ...style, grow })!;
	const move = minus(halfway(before.start, before.end), halfway(after.start, after.end));
	return { style: { grow }, move };
}

type Letter = Omit<SfxLetterChange, 'at'>;

/** Moves a letter within a word that may be turned and resized itself. */
export function moveLetter(letter: Letter, style: SfxStyle, by: Point): Partial<Letter> {
	const turn = (-(style.turn ?? 0) * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const scale = style.scale ?? 1;
	return {
		x: letter.x + (by.x * cos - by.y * sin) / scale,
		y: letter.y + (by.x * sin + by.y * cos) / scale
	};
}

/** Pulls a letter from `from` to `to`, two places relative to its middle. */
export function resizeLetter(letter: Letter, from: Point, to: Point): Partial<Letter> {
	return { scale: within((letter.scale * dot(from, to)) / dot(from, from), LETTER_SCALES) };
}

/** Degrees after turning along from one place to another, both relative to the middle. */
export function turnedBy(turn: number, from: Point, to: Point): number {
	return level(turn + degrees(Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)));
}

export function turnLetter(letter: Letter, from: Point, to: Point): Partial<Letter> {
	return { turn: turnedBy(letter.turn, from, to) };
}
