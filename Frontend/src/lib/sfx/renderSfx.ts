/**
 * Draws an English sound effect in the measured style of the Japanese one.
 *
 * The editor and the export both use this, so they always show the same thing.
 */
import type { MangaBubble, Point, SfxStyle } from '$lib/stores/EditorTypes';
import { getBBox, sfxFontOf, toFontText } from '$lib/export/textLayout';
import { sfxText, type SfxText } from './asText';
import { layoutSfx, type Letter, type SfxShape } from './layout';
import { paintSfx } from './paint';
import { withCapitals } from './style';

const SCALE = 3; // drawn larger than the page, to stay crisp when zoomed
const MOST_PIXELS = 24e6; // huge effects are drawn less large, or they take seconds

export interface SfxImage {
	canvas: HTMLCanvasElement;
	/** Place and size on the page, in page pixels. */
	x: number;
	y: number;
	width: number;
	height: number;
	/** The same letters as plain text. */
	letters: SfxText;
}

function measureLetters(ctx: CanvasRenderingContext2D, text: string, font: string) {
	ctx.font = sfxFontOf(font, 200);
	const capital = ctx.measureText('H').actualBoundingBoxAscent || 140;
	const lines: Letter[][] = text.split('\n').map((line) =>
		[...line].map((char) => ({
			char,
			ratio: Math.max(ctx.measureText(char).width / capital, 0.15)
		}))
	);
	return { capital, lines };
}

/** Everything about where the letters of a sound effect go, in page pixels. */
export interface PlacedSfx extends SfxShape {
	font: string;
	/** Height of a capital at font size 200. */
	capital: number;
	/** How many letters each line has. */
	lengths: number[];
	/** The letters one by one, as they are lettered. */
	word: string[];
}

/** Places a sound effect as if it was not moved by its offset. */
export function placeSfx(
	bubble: MangaBubble,
	style: SfxStyle | null | undefined = bubble.typeset?.sfx
): PlacedSfx | null {
	const typed = bubble.en_text
		?.trim()
		.replace(/[^\S\n]+/g, ' ')
		.replace(/ ?\n ?/g, '\n');
	if (!style || !typed) return null;
	const font = bubble.typeset!.fontFamily;
	const text = toFontText(withCapitals(typed, style.capitals), font);

	const ctx = document.createElement('canvas').getContext('2d')!;
	const { capital, lines } = measureLetters(ctx, text, font);
	const shape = layoutSfx(lines, style, bubble.id);
	if (!shape) return null;
	const box = getBBox(bubble.points);
	const onPage = <T extends Point>(p: T): T => ({ ...p, x: p.x + box.x, y: p.y + box.y });
	return {
		...shape,
		letters: shape.letters.map(onPage),
		start: onPage(shape.start),
		middle: onPage(shape.middle),
		end: onPage(shape.end),
		tip: onPage(shape.tip),
		font,
		capital,
		lengths: lines.map((line) => line.length).filter(Boolean),
		word: shape.letters.map((p) => p.char)
	};
}

/** `sharpness` is how many pixels to draw for one of the page. */
export function renderSfx(bubble: MangaBubble, sharpness = SCALE): SfxImage | null {
	const style = bubble.typeset?.sfx;
	const sfx = placeSfx(bubble);
	if (!style || !sfx) return null;
	const { letters: placed, font, capital, lengths } = sfx;

	// Torn edges reach further out in places.
	const margin = style.edge * (1 + 1.2 * style.roughness) + 2 * style.outline + 4;
	// Small letters such as g reach below the line.
	const share = style.capitals === 'first' ? 1 : 0.6;
	const reach = placed.map((p) => Math.hypot(p.width, p.height) * share + margin);
	const x = Math.floor(Math.min(...placed.map((p, i) => p.x - reach[i])));
	const y = Math.floor(Math.min(...placed.map((p, i) => p.y - reach[i])));
	const width = Math.ceil(Math.max(...placed.map((p, i) => p.x + reach[i]))) - x;
	const height = Math.ceil(Math.max(...placed.map((p, i) => p.y + reach[i]))) - y;
	const scale = Math.min(sharpness, Math.sqrt(MOST_PIXELS / (width * height)));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

	ctx.font = sfxFontOf(font, 200);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'alphabetic';
	placed.forEach((p) => {
		ctx.setTransform(scale, 0, 0, scale, (p.x - x) * scale, (p.y - y) * scale);
		ctx.rotate(p.angle);
		ctx.scale(p.width / (p.ratio * capital), p.height / capital);
		ctx.fillText(p.char, 0, capital / 2);
	});

	const drawn = ctx.getImageData(0, 0, canvas.width, canvas.height);
	const cover = new Float32Array(canvas.width * canvas.height);
	for (let i = 0; i < cover.length; i++) cover[i] = drawn.data[i * 4 + 3] / 255;
	const shape = { width: canvas.width, height: canvas.height, cover };
	drawn.data.set(paintSfx(shape, style, scale, bubble.id, x, y));
	ctx.putImageData(drawn, 0, 0);
	return { canvas, x, y, width, height, letters: sfxText(placed, lengths, capital / 200) };
}
