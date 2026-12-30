/** Turns the bare shape of the letters into lettering with a fill, outline and white edge. */
import type { SfxStyle } from '$lib/stores/EditorTypes';
import { seeded } from './layout';

/** Coverage from 0 to 1 per pixel, row by row. */
export interface Shape {
	width: number;
	height: number;
	cover: Float32Array;
}

/** Squared distance from every pixel to the nearest one where `inside` holds. */
function squaredDistance(shape: Shape, inside: (cover: number) => boolean): Float32Array {
	const { width, height, cover } = shape;
	const FAR = 1e9;
	const grid = Float32Array.from(cover, (c) => (inside(c) ? 0 : FAR));
	const size = Math.max(width, height);
	const line = new Float32Array(size);
	const parabola = new Int32Array(size);
	const border = new Float32Array(size + 1);

	// Lower envelope of parabolas (Felzenszwalb & Huttenlocher), down then across.
	const sweep = (count: number, offset: number, step: number) => {
		for (let i = 0; i < count; i++) line[i] = grid[offset + i * step];
		let k = 0;
		parabola[0] = 0;
		border[0] = -Infinity;
		border[1] = Infinity;
		const crossing = (q: number, p: number) =>
			(line[q] + q * q - (line[p] + p * p)) / (2 * q - 2 * p);
		for (let q = 1; q < count; q++) {
			let s = crossing(q, parabola[k]);
			while (s <= border[k]) s = crossing(q, parabola[--k]);
			parabola[++k] = q;
			border[k] = s;
			border[k + 1] = Infinity;
		}
		k = 0;
		for (let q = 0; q < count; q++) {
			while (border[k + 1] < q) k++;
			grid[offset + q * step] = (q - parabola[k]) ** 2 + line[parabola[k]];
		}
	};
	for (let x = 0; x < width; x++) sweep(height, x, width);
	for (let y = 0; y < height; y++) sweep(width, y * width, 1);
	return grid;
}

/** Distance to the letters' edge: positive outside, negative inside. */
export function edgeDistance(shape: Shape): Float32Array {
	const outside = squaredDistance(shape, (c) => c >= 0.5);
	const inside = squaredDistance(shape, (c) => c < 0.5);
	return outside.map((d, i) => (d > 0 ? Math.sqrt(d) - 0.5 : 0.5 - Math.sqrt(inside[i])));
}

/** Noise from -1 to 1 that wanders over about `wavelength` pixels, with sharp turns or without. */
function wander(
	random: () => number,
	width: number,
	height: number,
	wavelength: number,
	isSharp = false
) {
	const columns = Math.ceil(width / wavelength) + 2;
	const knots = Float32Array.from(
		{ length: columns * (Math.ceil(height / wavelength) + 2) },
		() => random() * 2 - 1
	);
	const ease = (t: number) => (isSharp ? t : t * t * (3 - 2 * t));
	return (x: number, y: number) => {
		const [gx, gy] = [x / wavelength, y / wavelength];
		const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
		const [fx, fy] = [ease(gx - ix), ease(gy - iy)];
		const at = (dx: number, dy: number) => knots[(iy + dy) * columns + ix + dx];
		const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
		const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
		return top + (bottom - top) * fy;
	};
}

/** How rough lettering strays at a place, in pixels: above 0 takes away from it. */
interface Rough {
	/** Moves the edge of the letters. */
	letter: (x: number, y: number) => number;
	/** Moves the edge of the white around them. */
	rim: (x: number, y: number) => number;
	/** How much paper shows through the ink, from 0 to 1. */
	bare: (x: number, y: number) => number;
}

const NONE = () => 0;
const BRUSH_ANGLE = -0.3; // radians: up to the right, as a hand draws

function roughOf(style: SfxStyle, shape: Shape, stroke: number, seed: number, edge: number): Rough {
	const { width, height } = shape;
	const amount = style.roughness;
	if (!amount) return { letter: NONE, rim: NONE, bare: NONE };
	const random = seeded(seed);
	const noise = (share: number, isSharp = false) =>
		wander(random, width, height, Math.max(2, share * stroke), isSharp);

	if (style.edges === 'torn') {
		const [bites, teeth, rimTeeth] = [noise(0.45, true), noise(0.16, true), noise(0.2, true)];
		const deep = 0.16 * amount ** 0.8;
		return {
			letter: (x, y) => deep * stroke * (bites(x, y) + teeth(x, y) + 0.2),
			rim: (x, y) => 3 * deep * edge * (bites(x, y) + 1.4 * rimTeeth(x, y)),
			bare: NONE
		};
	}
	if (style.edges === 'brush') {
		// The hairs of the brush draw long lines, so they fray the ends of strokes that
		// run along with them, and leave gaps where the brush runs dry.
		const dry = noise(1.3);
		const across = 0.055 * stroke;
		const along = 2.2 * stroke;
		const [cos, sin] = [Math.cos(BRUSH_ANGLE), Math.sin(BRUSH_ANGLE)];
		const reach = width + height;
		const lines = wander(random, reach / along + 2, (2 * reach) / across + 2, 1, true);
		const hairs = (x: number, y: number) =>
			lines((x * cos + y * sin + height) / along, (y * cos - x * sin + reach) / across);
		return {
			letter: (x, y) =>
				amount * stroke * (0.13 * hairs(x, y) * (1 + dry(x, y)) + 0.1 * dry(x, y) + 0.02),
			rim: NONE,
			bare: (x, y) =>
				Math.min(Math.max(5 * (0.8 * hairs(x, y) + 1.3 * dry(x, y) + 0.6 * amount - 1.05), 0), 1)
		};
	}
	const [coarse, fine] = [
		wander(random, width, height, Math.max(3, 0.9 * stroke)),
		wander(random, width, height, Math.max(2, 0.3 * stroke))
	];
	const swing = amount * 0.12 * stroke;
	return {
		letter: (x, y) => swing * (0.7 * coarse(x, y) + 0.3 * fine(x, y)),
		rim: NONE,
		bare: NONE
	};
}

/**
 * RGBA pixels of the finished lettering. Lengths in `style` are page pixels and
 * `scale` is how many shape pixels make one; `left` and `top` are the shape's
 * place on the page, so that screentone dots line up with it.
 */
export function paintSfx(
	shape: Shape,
	style: SfxStyle,
	scale: number,
	seed: number,
	left = 0,
	top = 0
): Uint8ClampedArray {
	const { width, height } = shape;
	const distance = edgeDistance(shape);
	const pixels = new Uint8ClampedArray(width * height * 4);

	let deepest = 0;
	for (const d of distance) if (-d > deepest) deepest = -d;
	const outlined = style.fill !== 'solid';
	// The fill has to show, however small the letters are: thin the outline first,
	// then thicken the letters.
	const outline =
		outlined && style.outline > 0
			? Math.max(Math.min(style.outline * scale, 0.4 * deepest), 0.8 * scale)
			: 0;
	// Torn and brushed edges need more room, and less of them goes into the fill.
	const isRagged = style.roughness > 0 && !!style.edges && style.edges !== 'wavy';
	const room = isRagged ? 2.2 + style.roughness : 2.2;
	const inwards = isRagged ? 0.4 : 1;
	const grow = outlined ? Math.max(0, room * outline - deepest) : 0;
	const edge = style.edge * scale;

	const rough = roughOf(style, shape, Math.max(2 * deepest, 4), seed, edge);

	// Strokes too narrow for a few dots get the grey those dots would make.
	const inner = 2 * (deepest + grow - outline);
	const pitch = inner >= 2.5 * style.dotPitch * scale ? style.dotPitch * scale : 0;
	const darkness = 1 - style.tone / 255;
	const tint = style.fill === 'clear' ? (style.tint ?? 0) : 0;
	const dot = pitch * Math.sqrt((style.fill === 'clear' ? Math.max(tint, 0) : darkness) / Math.PI);
	const step = (d: number) => Math.min(Math.max(0.5 - d, 0), 1); // soft edge, 1 px wide

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			const stray = rough.letter(x, y);
			const d = distance[i] + stray - grow;
			const toFill = distance[i] + inwards * stray - grow + outline;
			const inEdge = edge > 0 ? step(distance[i] + rough.rim(x, y) - grow - edge) : 0;
			const inLetter = d < 1 ? step(d) * (1 - rough.bare(x, y)) : 0;
			const alpha = Math.max(inEdge, inLetter);
			if (alpha <= 0) continue;

			/** How much of this pixel a screentone's dots cover. */
			const dots = () => {
				// On a grid turned by 45 degrees.
				const [px, py] = [x + left * scale, y + top * scale];
				const u = (px + py) / Math.SQRT2 / pitch;
				const v = (px - py) / Math.SQRT2 / pitch;
				return step(Math.hypot(u - Math.round(u), v - Math.round(v)) * pitch - dot);
			};
			if (style.fill === 'clear') {
				const open = inLetter * step(toFill);
				const veil = open * (tint > 0 && pitch > 0 ? dots() : Math.abs(tint));
				const white = Math.max(inEdge - inLetter, 0) + (tint < 0 ? veil : 0);
				const total = inLetter - open + (tint > 0 ? veil : 0) + white;
				if (total <= 0) continue;
				pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = (255 * white) / total;
				pixels[i * 4 + 3] = total * 255;
				continue;
			}

			let grey = style.fill === 'solid' ? style.tone : 0;
			if (outlined) {
				let fill = 255;
				if (style.fill === 'tone') fill = pitch > 0 ? 255 * (1 - dots()) : style.tone;
				grey = fill * step(toFill);
			}
			const value = grey * inLetter + 255 * (1 - inLetter);
			pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = value;
			pixels[i * 4 + 3] = alpha * 255;
		}
	}
	return pixels;
}
