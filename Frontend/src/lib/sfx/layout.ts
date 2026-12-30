/** Places the letters of an English sound effect where the Japanese ones stood. */
import type { Point, SfxSpinePoint, SfxStyle } from '$lib/stores/EditorTypes';
import { changesFor, withChanges } from './letters';

/** A letter's advance width, as a share of the font's capital height. */
export interface Letter {
	char: string;
	ratio: number;
}

export interface PlacedLetter extends Letter {
	/** Centre, in page pixels. */
	x: number;
	y: number;
	width: number;
	/** Height of a capital. */
	height: number;
	/** Radians, clockwise. */
	angle: number;
}

/** A sound effect with its letters in place, and the points that handles hold on to. */
export interface SfxShape {
	letters: PlacedLetter[];
	/** Where the word starts and ends, and the middle between, all halfway up the letters. */
	start: Point;
	middle: Point;
	end: Point;
	/** Above `end`, or to the right of it in a stack, as far out as the letters go there. */
	tip: Point;
	/** Radians, clockwise, by which a level frame has to be turned to fit the word. */
	angle: number;
	/** The letters are below each other. */
	isStacked: boolean;
}

const MOST_STRETCH = 1.6; // lettering is often drawn taller or wider, up to a point
const ACROSS = 1.45; // a level word may reach past the column the original stood in
const GAP = 0.94; // share of its cell a letter fills
const LINE_PITCH = 1.12; // from one line to the next, in letter heights
const SMALL = /[.,'’\-–~…]/;

/** Repeatable random numbers from 0 to 1. */
export function seeded(seed: number): () => number {
	let state = seed >>> 0 || 1;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface SpineSpot {
	x: number;
	y: number;
	size: number;
	angle: number;
}

/** The point a share `t` of the way along the line, and which way the line runs there. */
function along(spine: SfxSpinePoint[], t: number): SpineSpot {
	const lengths = spine.slice(1).map((p, i) => Math.hypot(p.x - spine[i].x, p.y - spine[i].y));
	const total = lengths.reduce((sum, l) => sum + l, 0);
	let left = Math.min(Math.max(t, 0), 1) * total;
	let i = 0;
	while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
	const [a, b] = [spine[i], spine[i + 1]];
	const f = lengths[i] ? left / lengths[i] : 0;
	return {
		x: a.x + (b.x - a.x) * f,
		y: a.y + (b.y - a.y) * f,
		size: a.size + (b.size - a.size) * f,
		angle: Math.atan2(b.y - a.y, b.x - a.x)
	};
}

function spineLength(spine: SfxSpinePoint[]): number {
	return spine
		.slice(1)
		.reduce((sum, p, i) => sum + Math.hypot(p.x - spine[i].x, p.y - spine[i].y), 0);
}

/** Splits the line into one cell per letter, larger where the original was larger. */
function cells(spine: SfxSpinePoint[], shares: number[]) {
	let middles = shares.map((_, i) => (i + 0.5) / shares.length);
	let result: { spot: SpineSpot; length: number }[] = [];
	for (let pass = 0; pass < 3; pass++) {
		const spots = middles.map((t) => along(spine, t));
		const weights = shares.map((share, i) => share * spots[i].size);
		const total = weights.reduce((sum, w) => sum + w, 0);
		let start = 0;
		middles = weights.map((w) => {
			const middle = (start + w / 2) / total;
			start += w;
			return middle;
		});
		const length = spineLength(spine);
		result = weights.map((w, i) => ({
			spot: along(spine, middles[i]),
			length: (w / total) * length
		}));
	}
	return result;
}

/** The middle `share` of the line. */
function middlePart(spine: SfxSpinePoint[], share: number): SfxSpinePoint[] {
	if (share >= 1) return spine;
	const total = spineLength(spine);
	const [from, to] = [(1 - share) / 2, (1 + share) / 2];
	let passed = 0;
	const inside = spine.filter((p, i) => {
		if (i) passed += Math.hypot(p.x - spine[i - 1].x, p.y - spine[i - 1].y);
		return passed > from * total && passed < to * total;
	});
	return [along(spine, from), ...inside, along(spine, to)];
}

/** Moves the letters of one line apart, or together, without changing their size. */
function spaced(line: PlacedLetter[], spacing: number): PlacedLetter[] {
	if (!spacing || line.length < 2) return line;
	const gap = spacing * Math.max(...line.map((p) => p.height));
	let [dx, dy] = [0, 0];
	const moved = line.map((p, i) => {
		if (i) {
			const [x, y] = [p.x - line[i - 1].x, p.y - line[i - 1].y];
			const length = Math.hypot(x, y) || 1;
			dx += (x / length) * gap;
			dy += (y / length) * gap;
		}
		return { ...p, x: p.x + dx, y: p.y + dy };
	});
	return moved.map((p) => ({ ...p, x: p.x - dx / 2, y: p.y - dy / 2 }));
}

/**
 * Sets each line on its share of the spine, side by side in the room there is, with
 * letters of one size. Lines follow each other downwards, stacked ones to the right.
 */
function inLines(
	lines: Letter[][],
	spine: SfxSpinePoint[],
	spacing: number,
	share: (letter: Letter) => number,
	place: (letters: Letter[], spine: SfxSpinePoint[]) => PlacedLetter[],
	stackTilt?: number
): PlacedLetter[][] {
	const lengths = lines.map((line) => line.reduce((sum, l) => sum + share(l), 0));
	const longest = Math.max(...lengths);
	const narrow = spine.map((p) => ({ ...p, size: p.size / lines.length }));
	const set = lines.map((line, i) =>
		spaced(place(line, middlePart(narrow, lengths[i] / longest)), spacing)
	);
	const thick = (p: PlacedLetter) => (stackTilt === undefined ? p.height : p.width);
	const pitch = LINE_PITCH * Math.max(...set.flat().map(thick));
	return set.map((line, i) => {
		const shift = (i - (lines.length - 1) / 2) * pitch;
		return line.map((p) => {
			const angle = stackTilt ?? p.angle + Math.PI / 2;
			return { ...p, x: p.x + shift * Math.cos(angle), y: p.y + shift * Math.sin(angle) };
		});
	});
}

const stackShare = ({ char }: Letter) => (char === ' ' ? 0.4 : SMALL.test(char) ? 0.5 : 1);

/** One letter below the other, each upright apart from the original's lean. */
function stacked(letters: Letter[], spine: SfxSpinePoint[], tilt: number): PlacedLetter[] {
	const shares = letters.map(stackShare);
	return cells(spine, shares).map(({ spot, length }, i) => {
		const { char, ratio } = letters[i];
		let height = (length / shares[i]) * GAP;
		let width = Math.min(spot.size, ratio * height * MOST_STRETCH);
		if (width < 0.75 * ratio * height) height = width / (0.75 * ratio);
		return { char, ratio, x: spot.x, y: spot.y, width, height, angle: tilt };
	});
}

/** The word running along the line, turned with it. */
function running(letters: Letter[], spine: SfxSpinePoint[]): PlacedLetter[] {
	return cells(
		spine,
		letters.map((l) => l.ratio)
	).map(({ spot, length }, i) => {
		const { char, ratio } = letters[i];
		const height = Math.min(spot.size, (length / ratio) * MOST_STRETCH);
		const width = Math.min(length * GAP, ratio * height * MOST_STRETCH);
		return { char, ratio, x: spot.x, y: spot.y, width, height, angle: spot.angle };
	});
}

/** A level line across the middle of one that runs down. */
function across(spine: SfxSpinePoint[], tilt: number): SfxSpinePoint[] {
	const middle = along(spine, 0.5);
	const half = (Math.max(...spine.map((p) => p.size)) * ACROSS) / 2;
	const height = spineLength(spine);
	return [-1, 1].map((side) => ({
		x: middle.x + side * half * Math.cos(tilt),
		y: middle.y + side * half * Math.sin(tilt),
		size: height
	}));
}

/** The line pulled straight and turned to this angle, around its middle. */
function straightened(spine: SfxSpinePoint[], angle: number): SfxSpinePoint[] {
	const middle = along(spine, 0.5);
	let passed = -spineLength(spine) / 2;
	return spine.map((p, i) => {
		if (i) passed += Math.hypot(p.x - spine[i - 1].x, p.y - spine[i - 1].y);
		return {
			x: middle.x + passed * Math.cos(angle),
			y: middle.y + passed * Math.sin(angle),
			size: p.size
		};
	});
}

/** How large the letters read: the size of an unstretched letter in the same place. */
function legibleSize(placed: PlacedLetter[]): number {
	const sizes = placed
		.filter((p) => p.char !== ' ')
		.map((p) => Math.min(p.height, p.width / p.ratio))
		.sort((a, b) => a - b);
	return sizes[Math.floor(sizes.length / 2)] ?? 0;
}

/** Places the letters of every line, in reading order. */
export function layoutSfx(lines: Letter[][], style: SfxStyle, seed: number): SfxShape | null {
	lines = lines.filter((line) => line.length > 0);
	if (lines.length === 0 || style.spine.length < 2) return null;
	const spine = scaledSpine(style.spine, style.scale ?? 1);
	const tilt = (style.tilt * Math.PI) / 180;

	const spacing = style.spacing ?? 0;
	const ratio = (letter: Letter) => letter.ratio;
	// A sideways word that is set downwards, or level, keeps its length.
	const down = style.vertical ? spine : straightened(spine, tilt + Math.PI / 2);
	const level = style.vertical ? across(spine, tilt) : straightened(spine, tilt);
	const ways = {
		stacked: () => inLines(lines, down, spacing, stackShare, (l, s) => stacked(l, s, tilt), tilt),
		across: () => inLines(lines, level, spacing, ratio, running),
		rotated: () => inLines(lines, down, spacing, ratio, running)
	};

	let placed: PlacedLetter[][];
	let upright = false; // stacked letters stay upright when the word is bent
	if (style.arrange && style.arrange !== 'auto') {
		placed = ways[style.arrange]();
		upright = style.arrange === 'stacked';
	} else if (!style.vertical) {
		placed = inLines(lines, spine, spacing, ratio, running);
	} else {
		// Level words read best, turned ones and tall stacks worst, so size alone
		// doesn't decide.
		const options = [
			{ placed: ways.stacked(), ease: Math.min(1, 5 / Math.max(...lines.map((l) => l.length))) },
			{ placed: ways.across(), ease: 1.2 },
			{ placed: ways.rotated(), ease: 0.7 }
		];
		const worth = (o: (typeof options)[number]) => legibleSize(o.placed.flat()) * o.ease;
		const best = options.reduce((best, o) => (worth(o) > worth(best) ? o : best));
		placed = best.placed;
		upright = best === options[0];
	}

	const axis = axisOf(placed, upright);
	const sized = sizedAlong(placed, axis, style.stretch ?? 1, style.grow ?? 0, upright);
	const bend = bending(placed, axis, style.stretch ?? 1, style.curve ?? 0);
	const bow = sized.lines.flat().map((p) => {
		const { x, y, angle } = bend(p);
		return { ...p, x, y, angle: p.angle + (upright ? 0 : angle) };
	});
	const changes = changesFor(
		style,
		bow.map((p) => p.char)
	);
	const angle = ((style.turn ?? 0) * Math.PI) / 180;
	const turn = turning(middleOf(bow), angle);
	const word = withChanges(bow, changes, style.scale ?? 1).map((p) => ({
		...p,
		...turn(p),
		angle: p.angle + angle
	}));

	// A little unevenness, as in anything lettered by hand.
	const random = seeded(seed);
	const loose = 0.35 + 0.65 * style.roughness;
	const letters = word.map((p) => ({
		...p,
		angle: p.angle + (random() - 0.5) * 0.14 * loose,
		height: p.height * (1 - random() * 0.1 * loose)
	}));

	const { half } = axis;
	const guide = (along: number, across: number) => turn(bend(sized.at(along, across)));
	return {
		letters,
		start: guide(-half, 0),
		middle: guide(0, axis.acrossMiddle),
		end: guide(half, 0),
		tip: guide(half, -axis.reach),
		angle: angle + (upright ? tilt : Math.atan2(axis.uy, axis.ux)),
		isStacked: upright
	};
}

function middleOf(points: { x: number; y: number }[]) {
	return {
		x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
		y: points.reduce((sum, p) => sum + p.y, 0) / points.length
	};
}

/** The straight line from where a word starts to where it ends, through its middle. */
interface Axis extends Point {
	/** Which way it runs. */
	ux: number;
	uy: number;
	/** Half its length. */
	half: number;
	/** How far the letters go to its sides. */
	reach: number;
	/** How far beside it the middle of the word is, if the original was curved. */
	acrossMiddle: number;
}

function longestOf(lines: PlacedLetter[][]) {
	const ends = lines.map((line) => ({ line, first: line[0], last: line[line.length - 1] }));
	const lengthOf = ({ first, last }: (typeof ends)[number]) =>
		Math.hypot(last.x - first.x, last.y - first.y);
	const longest = ends.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
	return { ...longest, length: lengthOf(longest) };
}

function axisOf(lines: PlacedLetter[][], upright: boolean): Axis {
	const { line, first, last } = longestOf(lines);
	/** The outer side of the first or last letter. */
	const side = (p: PlacedLetter, way: number) => {
		const angle = p.angle + (upright ? Math.PI / 2 : 0);
		const reach = (way * (upright ? p.height : p.width)) / 2;
		return { x: p.x + reach * Math.cos(angle), y: p.y + reach * Math.sin(angle) };
	};
	const [start, end] = [side(first, -1), side(last, 1)];
	const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
	const [ux, uy] = [(end.x - start.x) / length, (end.y - start.y) / length];

	// Several lines are as good as one, halfway between them.
	const all = lines.flat();
	const [here, middle] = [middleOf(line), middleOf(all)];
	const [x, y] = [
		(start.x + end.x) / 2 + middle.x - here.x,
		(start.y + end.y) / 2 + middle.y - here.y
	];
	const across = (p: Point) => (p.y - y) * ux - (p.x - x) * uy;
	const reach = Math.max(
		...all.map((p) => Math.abs(across(p)) + (upright ? p.width : p.height) / 2)
	);
	const inner = line[Math.floor((line.length - 1) / 2)];
	const other = line[Math.ceil((line.length - 1) / 2)];
	const acrossMiddle = (across(inner) + across(other)) / 2 - across(here) + across(middle);
	return { x, y, ux, uy, half: length / 2, reach, acrossMiddle };
}

/** Makes the word longer along its axis, and its letters larger towards the end. */
function sizedAlong(
	lines: PlacedLetter[][],
	{ x, y, ux, uy, half }: Axis,
	stretch: number,
	grow: number,
	upright: boolean
) {
	const at = (along: number, across: number): Point => {
		const t = along / half;
		const a = stretch * (along + (grow * half * (t * t - 1)) / 2);
		const c = across * (1 + grow * t);
		return { x: x + a * ux - c * uy, y: y + a * uy + c * ux };
	};
	if (stretch === 1 && !grow) return { lines, at };
	const place = (p: PlacedLetter): PlacedLetter => {
		const along = (p.x - x) * ux + (p.y - y) * uy;
		const across = (p.y - y) * ux - (p.x - x) * uy;
		const size = Math.max(1 + (grow * along) / half, 0.1);
		return {
			...p,
			...at(along, across),
			width: p.width * size * (upright ? 1 : stretch),
			height: p.height * size * (upright ? stretch : 1),
			// Lines above and below the middle fan out as the word grows.
			angle: p.angle + (upright ? 0 : Math.atan2((grow * across) / half, stretch * size))
		};
	};
	return { lines: lines.map((line) => line.map(place)), at };
}

/**
 * Bows the word into an arc around its middle. The angle is that of the arc at each place.
 * `lines` are the letters before they are sized, so that a growing word keeps its arc.
 */
function bending(
	lines: PlacedLetter[][],
	axis: Axis,
	stretch: number,
	curve: number
): (p: Point) => Point & { angle: number } {
	const longest = longestOf(lines);
	const { first, last } = longest;
	if (!curve || longest.length === 0) return ({ x, y }) => ({ x, y, angle: 0 });
	const [ux, uy] = [(last.x - first.x) / longest.length, (last.y - first.y) / longest.length];
	const middle = middleOf(lines.flat());
	const length = longest.length * stretch;
	const further = (stretch - 1) * ((middle.x - axis.x) * axis.ux + (middle.y - axis.y) * axis.uy);
	middle.x += further * axis.ux;
	middle.y += further * axis.uy;
	return ({ x, y }) => {
		const t = (2 * ((x - middle.x) * ux + (y - middle.y) * uy)) / length;
		const shift = curve * 0.25 * length * (t * t - 1 / 3);
		return { x: x - shift * uy, y: y + shift * ux, angle: Math.atan(curve * t) };
	};
}

/** Turns points around this one. */
function turning(middle: Point, angle: number): (p: Point) => Point {
	if (!angle) return ({ x, y }) => ({ x, y });
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	return ({ x, y }) => ({
		x: middle.x + (x - middle.x) * cos - (y - middle.y) * sin,
		y: middle.y + (x - middle.x) * sin + (y - middle.y) * cos
	});
}

function scaledSpine(spine: SfxSpinePoint[], scale: number): SfxSpinePoint[] {
	const { x, y } = middleOf(spine);
	return spine.map((p) => ({
		x: x + (p.x - x) * scale,
		y: y + (p.y - y) * scale,
		size: p.size * scale
	}));
}
