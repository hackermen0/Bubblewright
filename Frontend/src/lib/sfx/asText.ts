/** Describes a lettered sound effect as ordinary text, for programs that can edit that. */
import type { PlacedLetter } from './layout';

export interface SfxText {
	/** With a line break after every letter where they stand below each other. */
	text: string;
	fontSize: number;
	/** Width of the letters, as a share of their normal width. */
	stretch: number;
	/** Extra room between letters, in page pixels. */
	spacing: number;
	/** From one baseline to the next. */
	leading: number;
	/** Radians, clockwise. */
	angle: number;
	/** Middle of the first line's baseline, in page pixels. */
	x: number;
	y: number;
}

const LINE_PITCH = 1.12; // the same as between the lines of a sound effect

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);
const middleOf = (numbers: number[]) =>
	[...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** A line for each letter. Dots and the like stay together, or they would take up a line each. */
function oneBelowTheOther<T extends PlacedLetter>(letters: T[]): T[][] {
	const lines: T[][] = [];
	letters.forEach((letter, i) => {
		const isMark = (at: number) => /[.!?~…-]/.test(letters[at]?.char ?? '');
		if (isMark(i) && isMark(i - 1)) lines[lines.length - 1].push(letter);
		else lines.push([letter]);
	});
	return lines;
}

/**
 * Letters of a sound effect each have a size and lean of their own, and text has one of both.
 * `lengths` are the letters in each line, and `capital` a capital's height at font size 1.
 */
export function sfxText(placed: PlacedLetter[], lengths: number[], capital: number): SfxText {
	const angle = Math.atan2(
		sum(placed.map((p) => Math.sin(p.angle))),
		sum(placed.map((p) => Math.cos(p.angle)))
	);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const height = middleOf(placed.map((p) => p.height));
	const stretch = middleOf(placed.map((p) => p.width / (p.ratio * p.height)));

	// As if the word was level: how far along and how far down each letter is.
	const level = placed.map((p) => ({
		...p,
		along: p.x * cos + p.y * sin,
		down: p.y * cos - p.x * sin
	}));
	let start = 0;
	const words = lengths.map((length) => level.slice(start, (start += length)));
	const longest = words.reduce((a, b) => (b.length > a.length ? b : a));
	const [first, last] = [longest[0], longest[longest.length - 1]];
	const isStack = Math.abs(last.down - first.down) > Math.abs(last.along - first.along);

	const isTower = isStack && words.length === 1;
	const lines = isTower ? oneBelowTheOther(longest) : words;
	const downOf = (line: typeof level) => sum(line.map((p) => p.down)) / line.length;
	const leading =
		lines.length > 1 && isTower === isStack
			? (downOf(lines[lines.length - 1]) - downOf(lines[0])) / (lines.length - 1)
			: LINE_PITCH * height;

	const steps = longest
		.slice(1)
		.map(
			(p, i) =>
				Math.hypot(p.x - longest[i].x, p.y - longest[i].y) - (p.width + longest[i].width) / 2
		);
	const lefts = level.map((p) => p.along - p.width / 2);
	const rights = level.map((p) => p.along + p.width / 2);
	const along = (Math.min(...lefts) + Math.max(...rights)) / 2;
	const middle =
		isTower === isStack ? (downOf(lines[0]) + downOf(lines[lines.length - 1])) / 2 : downOf(level);
	const down = middle - ((lines.length - 1) / 2) * leading + height / 2;
	return {
		text: lines.map((line) => line.map((p) => p.char).join('')).join('\n'),
		fontSize: height / capital,
		stretch,
		spacing: isStack || !steps.length ? 0 : sum(steps) / steps.length,
		leading,
		angle,
		x: along * cos - down * sin,
		y: along * sin + down * cos
	};
}
