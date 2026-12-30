/**
 * Draws every layer of a page on its own. Pictures are these layers put together, and Photoshop
 * files are these layers as they are, so both show the same page.
 */
import { BACKEND_URL } from '$lib/config';
import {
	bubblesShowingOriginal,
	byKey,
	layerTree,
	type LayerKind,
	type LayerNode
} from '$lib/layers/tree';
import type { SfxText } from '$lib/sfx/asText';
import { renderSfx } from '$lib/sfx/renderSfx';
import {
	DEFAULT_TYPESET_STYLE,
	type MangaBubble,
	type MangaPage,
	type Point,
	type SfxStyle,
	type TypesetStyle
} from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';
import { letteringSize } from '$lib/stores/LetteringSize.svelte';
import { layoutBubble } from './bubbleLayout';
import {
	LARGE_PAGE,
	scaledLettering,
	scaledSfx,
	scaledStyle,
	type Art,
	type Enlarger
} from './enlarge';
import { fontsOf } from './pageFonts';
import { createStrokeCanvas, drawStrokes, keepChanges, loadPatches } from './strokes';
import {
	fontOf,
	getBBox,
	KERNING,
	sfxFontOf,
	turnAround,
	type Lettering,
	type LetteringPiece
} from './textLayout';

export interface DrawnLayer {
	node: LayerNode;
	/** For groups, from top to bottom. */
	children: DrawnLayer[];
	/** What is on it and where; missing for groups and empty layers. */
	picture?: Picture;
	/** Opaque where something else is in charge of the page, so where this doesn't show. */
	without?: HTMLCanvasElement;
	/** For dialogue: what is needed to write it as text. */
	text?: Dialogue;
	/** For styled sound effects: the picture before it was made to fit the page's pixels. */
	sharp?: Picture & { width: number; height: number };
	/** And the same in plain letters. */
	sfx?: PlainSfx;
}

export interface Dialogue {
	style: TypesetStyle;
	lettering: Lettering;
	/** Height of a "d", which is how far below the top of a text box its first line stands. */
	ascent: number;
}

export interface PlainSfx {
	letters: SfxText;
	fontFamily: string;
	color: string;
	/** Of the letters without their border: see-through ones have little or none. */
	opacity: number;
	border: Pick<TypesetStyle, 'outline' | 'outlineColor' | 'outlineWidth'>;
}

export interface Picture {
	canvas: HTMLCanvasElement;
	x: number;
	y: number;
}

export interface DrawnPage {
	width: number;
	height: number;
	/** From top to bottom. */
	layers: DrawnLayer[];
	original: HTMLCanvasElement;
	bubbles: MangaBubble[];
}

/** With `enlarger` everything comes out larger, unless the page is large already. */
export async function drawPageLayers(
	workspaceId: string | null,
	page: MangaPage,
	enlarger?: Enlarger
): Promise<DrawnPage> {
	const pageUrl = `/api/workspace/${workspaceId}/page/${page.pageId}`;
	const [originalImage, cleanedImage] = await Promise.all([
		fetchImage(`${pageUrl}/original-base64`),
		fetchImage(`${pageUrl}/inpainted-base64`),
		loadPatches(page.redrawingStrokes),
		// Text measured before its font is there is laid out with a replacement.
		fonts.ready(fontsOf(page.bubbles))
	]);
	await document.fonts.ready;

	const small = { width: originalImage.naturalWidth, height: originalImage.naturalHeight };
	const isLarge = Math.max(small.width, small.height) > LARGE_PAGE;
	const scale = enlarger && !isLarge ? enlarger.scale : 1;
	const sized = (image?: CanvasImageSource, { width, height } = small) => {
		const ctx = createStrokeCanvas(width, height);
		if (image) ctx.drawImage(image, 0, 0, width, height);
		return ctx;
	};
	const scanned = sized(originalImage).canvas;
	const erased = sized(cleanedImage);
	const painted = sized(erased.canvas);
	if (page.redrawingStrokes.length) {
		const clean = erased.getImageData(0, 0, small.width, small.height).data;
		drawStrokes(painted, { original: scanned, clean }, page.redrawingStrokes);
	}

	const inSize = async (canvas: HTMLCanvasElement, art: Art) =>
		scale === 1 ? canvas : enlarger!.enlarge(canvas, art);
	const cleaned = await inSize(erased.canvas, 'ai');
	const redrawn = page.redrawingStrokes.length ? await inSize(painted.canvas, 'ai') : cleaned;
	// Under a cleaned page, the scan only shows where something is hidden.
	const scanArt = page.layers.hidden.length ? 'ai' : 'plain';
	const original = page.inpaintedUrl ? await inSize(scanned, scanArt) : cleaned;
	const { width, height } = cleaned;

	const tree = layerTree(page);
	const showsStrokes = !tree.find((n) => n.kind === 'redrawing')?.isHidden;
	const under = showsStrokes ? redrawn : cleaned;
	const words = new Map(page.bubbles.map((b) => [b.id, drawText(b, page, small, scale)] as const));
	const bubbles =
		scale === 1
			? page.bubbles
			: page.bubbles.map((b) => ({
					...b,
					points: b.points.map(({ x, y }) => ({ x: x * scale, y: y * scale }))
				}));
	const insides = new Map<number, Picture>();
	let without: HTMLCanvasElement | undefined;
	if (page.inpaintedUrl && page.bubbles.some((b) => !b.is_sfx)) {
		const withOriginal = bubblesShowingOriginal(page, byKey(tree));
		without = drawInsides(tree, bubbles, words, under, insides, withOriginal);
	}

	const parts: Record<LayerKind, (node: LayerNode) => Partial<DrawnLayer>> = {
		panel: () => ({}),
		outside: () => ({}),
		bubble: () => ({}),
		text: ({ id }) => words.get(id)!,
		sfx: ({ id }) => words.get(id)!,
		inside: ({ id }) => ({ picture: insides.get(id) }),
		redrawing: () => {
			const pixelsOf = (canvas: HTMLCanvasElement) =>
				canvas.getContext('2d')!.getImageData(0, 0, width, height);
			const strokes = pixelsOf(redrawn);
			keepChanges(strokes.data, pixelsOf(cleaned).data);
			const only = sized(undefined, cleaned);
			only.putImageData(strokes, 0, 0);
			return { picture: { canvas: only.canvas, x: 0, y: 0 }, without };
		},
		cleaned: () => ({ picture: { canvas: cleaned, x: 0, y: 0 }, without }),
		original: () => ({ picture: { canvas: original, x: 0, y: 0 } })
	};
	const draw = (node: LayerNode): DrawnLayer => ({
		node,
		children: node.children.map(draw),
		...parts[node.kind](node)
	});
	return { width, height, layers: tree.map(draw), original, bubbles };
}

/** Puts the layers that show on top of each other. `wanted` leaves out other kinds. */
export function flatten(
	ctx: CanvasRenderingContext2D,
	layers: DrawnLayer[],
	wanted: (kind: LayerKind) => boolean = () => true
) {
	for (const { node, children, picture, without } of layers.toReversed()) {
		if (node.isHidden) continue;
		flatten(ctx, children, wanted);
		if (!picture || !wanted(node.kind)) continue;
		if (!without) {
			ctx.drawImage(picture.canvas, picture.x, picture.y);
			continue;
		}
		const rest = createStrokeCanvas(ctx.canvas.width, ctx.canvas.height);
		rest.drawImage(picture.canvas, picture.x, picture.y);
		rest.globalCompositeOperation = 'destination-out';
		rest.drawImage(without, 0, 0);
		ctx.drawImage(rest.canvas, 0, 0);
	}
}

/** Images arrive as base64 so the canvas is never tainted by another origin. */
async function fetchImage(endpoint: string): Promise<HTMLImageElement> {
	const res = await fetch(`${BACKEND_URL}${endpoint}`);
	if (!res.ok) throw new Error(`Failed to fetch image data from ${endpoint}`);
	const { base64 } = await res.json();
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error(`Failed to load image: ${endpoint}`));
		img.src = base64;
	});
}

/**
 * Cuts out the inside of every bubble, and returns where they are. Where bubbles overlap, the
 * lower one has the page. None covers the lettering of a layer below it. Hidden bubbles that don't
 * show the original stay part of the page.
 */
function drawInsides(
	tree: LayerNode[],
	bubbles: MangaBubble[],
	words: Map<number, { picture?: Picture }>,
	source: HTMLCanvasElement,
	insides: Map<number, Picture>,
	withOriginal: Set<number>
): HTMLCanvasElement {
	const { width, height } = source;
	const taken = createStrokeCanvas(width, height);
	const covered = createStrokeCanvas(width, height);
	const bottomUp = tree.flatMap((n) => [n, ...n.children.flatMap((c) => [c, ...c.children])]);
	for (const { kind, id, isHidden } of bottomUp.reverse()) {
		if (kind === 'text' || kind === 'sfx') {
			const picture = words.get(id)?.picture;
			if (!picture) continue;
			const letters = createStrokeCanvas(picture.canvas.width, picture.canvas.height);
			letters.drawImage(picture.canvas, 0, 0);
			hardenEdges(letters, 1);
			taken.drawImage(letters.canvas, picture.x, picture.y);
		} else if (kind === 'inside') {
			const shape = shapeOf(bubbles.find((b) => b.id === id)!.points, { width, height });
			if (!shape) continue;
			if (isHidden && !withOriginal.has(id)) {
				taken.drawImage(shape.canvas, shape.x, shape.y);
				continue;
			}
			const ctx = createStrokeCanvas(shape.canvas.width, shape.canvas.height);
			ctx.drawImage(shape.canvas, 0, 0);
			ctx.globalCompositeOperation = 'destination-out';
			ctx.drawImage(taken.canvas, -shape.x, -shape.y);
			ctx.globalCompositeOperation = 'source-in';
			ctx.drawImage(source, -shape.x, -shape.y);
			insides.set(id, { ...shape, canvas: ctx.canvas });
			covered.drawImage(ctx.canvas, shape.x, shape.y);
			taken.drawImage(shape.canvas, shape.x, shape.y);
		}
	}
	return covered.canvas;
}

/** Leaves nothing half see-through, so nothing is half in one layer and half in another. */
function hardenEdges(ctx: CanvasRenderingContext2D, from: number) {
	const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
	for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = pixels.data[i] < from ? 0 : 255;
	ctx.putImageData(pixels, 0, 0);
}

/** This shape filled in, as far as it is on the page. */
function shapeOf(points: Point[], page: { width: number; height: number }): Picture | undefined {
	const around = getBBox(points);
	const [x, y] = [Math.max(0, Math.floor(around.x)), Math.max(0, Math.floor(around.y))];
	const width = Math.min(page.width, Math.ceil(around.x + around.width)) - x;
	const height = Math.min(page.height, Math.ceil(around.y + around.height)) - y;
	if (width <= 0 || height <= 0) return undefined;
	const ctx = createStrokeCanvas(width, height);
	ctx.beginPath();
	for (const point of points) ctx.lineTo(point.x - x, point.y - y);
	ctx.fill();
	hardenEdges(ctx, 128);
	return { canvas: ctx.canvas, x, y };
}

/** This part of a picture of the page, or the same shape in one colour. */
export function cutOut(
	points: Point[],
	page: { width: number; height: number },
	source: HTMLCanvasElement | string
): Picture | undefined {
	const shape = shapeOf(points, page);
	if (!shape) return undefined;
	const ctx = shape.canvas.getContext('2d')!;
	ctx.globalCompositeOperation = 'source-in';
	if (typeof source === 'string') {
		ctx.fillStyle = source;
		ctx.fillRect(0, 0, shape.canvas.width, shape.canvas.height);
	} else {
		ctx.drawImage(source, -shape.x, -shape.y);
	}
	return shape;
}

function drawText(
	bubble: MangaBubble,
	page: MangaPage,
	size: { width: number; height: number },
	scale: number
): Partial<DrawnLayer> {
	const box = getBBox(bubble.points);
	if (!bubble.en_text?.trim() || box.width <= 0 || box.height <= 0) return {};
	const style = bubble.typeset ?? DEFAULT_TYPESET_STYLE;

	if (style.sfx) {
		const sfx = renderSfx(bubble);
		if (!sfx) return {};
		const [moveX, moveY] = [style.offsetX ?? 0, style.offsetY ?? 0];
		const [left, top] = [(sfx.x + moveX) * scale, (sfx.y + moveY) * scale];
		const [x, y] = [Math.floor(left), Math.floor(top)];
		const { letters, canvas } = sfx;
		const [width, height] = [sfx.width * scale, sfx.height * scale];
		const ctx = createStrokeCanvas(width + 1, height + 1);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(canvas, left - x, top - y, width, height);
		const moved = scaledSfx({ ...letters, x: letters.x + moveX, y: letters.y + moveY }, scale);
		return {
			picture: { canvas: ctx.canvas, x, y },
			sharp: { canvas, x: left, y: top, width, height },
			sfx: { letters: moved, fontFamily: style.fontFamily, ...coloursOf(style.sfx, scale) }
		};
	}

	// Laid out at the size of the editor, so that lines break where they do there.
	const layout = layoutBubble(bubble, page.bubbles, size, letteringSize.scale);
	const lettering = scale === 1 ? layout : scaledLettering(layout, scale);
	const drawn = scale === 1 ? style : scaledStyle(style, scale);
	const ctx = document.createElement('canvas').getContext('2d')!;
	ctx.font = fontOf(style, 100);
	const ascent = (ctx.measureText('d').actualBoundingBoxAscent * lettering.fontSize) / 100;
	return {
		picture: drawLettering(lettering, drawn),
		text: { style: drawn, lettering, ascent }
	};
}

/** The closest that letters of one colour with one border come to this style. */
function coloursOf(style: SfxStyle, scale: number): Pick<PlainSfx, 'color' | 'opacity' | 'border'> {
	const { fill, tone, outline, edge } = style;
	const tint = style.tint ?? 0;
	const isClear = fill === 'clear';
	const grey = isClear ? (tint > 0 ? 0 : 255) : Math.round(fill === 'hollow' ? 255 : tone);
	// Half of a border is behind the letters.
	const border =
		fill === 'solid' || !outline
			? { outline: edge >= 1, outlineColor: '#ffffff', outlineWidth: 2 * edge * scale }
			: { outline: true, outlineColor: '#000000', outlineWidth: 2 * outline * scale };
	const color = `#${grey.toString(16).padStart(2, '0').repeat(3)}`;
	return { color, opacity: isClear ? Math.abs(tint) : 1, border };
}

/** Draws a sound effect in plain letters, without its border. */
export function drawSfxText({ letters, fontFamily, color }: PlainSfx): Picture {
	const { text, fontSize, stretch, spacing, leading, angle } = letters;
	const lines = text.split('\n');
	const measure = document.createElement('canvas').getContext('2d')!;
	const setUp = (ctx: CanvasRenderingContext2D) => {
		ctx.font = sfxFontOf(fontFamily, fontSize);
		ctx.fontKerning = KERNING;
		ctx.letterSpacing = `${spacing / stretch}px`;
	};
	setUp(measure);
	const width = Math.max(...lines.map((line) => measure.measureText(line).width)) * stretch;
	const reach = Math.hypot(width / 2, lines.length * leading) + fontSize;
	const [x, y] = [Math.floor(letters.x - reach), Math.floor(letters.y - reach)];
	const ctx = createStrokeCanvas(Math.ceil(2 * reach) + 1, Math.ceil(2 * reach) + 1);
	setUp(ctx);
	ctx.textAlign = 'center';
	ctx.fillStyle = color;
	ctx.translate(letters.x - x, letters.y - y);
	ctx.rotate(angle);
	ctx.scale(stretch, 1);
	lines.forEach((line, i) => ctx.fillText(line, 0, i * leading));
	return { canvas: ctx.canvas, x, y };
}

/** Draws dialogue on a canvas just large enough for it. */
export function drawLettering(
	{ fontSize, pieces, box, turn }: Lettering,
	style: TypesetStyle
): Picture | undefined {
	if (!pieces.length) return undefined;
	// Letters may reach out of their line, and borders out of the letters.
	const margin = fontSize + (style.outline ? (style.outlineWidth ?? 2) : 0);
	const [left, top] = [box.x - margin, box.y - margin];
	const [right, bottom] = [box.x + box.width + margin, box.y + box.height + margin];
	const around = getBBox(
		[
			{ x: left, y: top },
			{ x: right, y: top },
			{ x: right, y: bottom },
			{ x: left, y: bottom }
		].map((corner) => turnAround(corner, turn))
	);
	const [x, y] = [Math.floor(around.x), Math.floor(around.y)];
	const ctx = createStrokeCanvas(
		Math.ceil(around.x + around.width) - x,
		Math.ceil(around.y + around.height) - y
	);
	ctx.translate(turn.x - x, turn.y - y);
	ctx.rotate(turn.angle);
	ctx.translate(-turn.x, -turn.y);
	ctx.font = fontOf(style, fontSize);
	ctx.fontKerning = KERNING;
	ctx.letterSpacing = `${style.letterSpacing ?? 0}px`;
	drawPieces(ctx, pieces, style);
	return { canvas: ctx.canvas, x, y };
}

/** Draws every border before any letter, so no border covers a neighbouring line. */
export function drawPieces(
	ctx: CanvasRenderingContext2D,
	pieces: LetteringPiece[],
	style: TypesetStyle
) {
	if (style.outline) {
		// Centred on the letter's edge, like the editor's -webkit-text-stroke.
		ctx.lineWidth = style.outlineWidth ?? 2;
		ctx.strokeStyle = style.outlineColor ?? '#ffffff';
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		for (const { text, x, y } of pieces) ctx.strokeText(text, x, y);
	}
	ctx.fillStyle = style.fontColor;
	for (const { text, x, y } of pieces) ctx.fillText(text, x, y);
}
