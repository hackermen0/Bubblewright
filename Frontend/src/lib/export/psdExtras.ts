/** What Photoshop files hold besides the page itself: things to compare with, or to edit. */
import type { Layer, LinkedFile } from 'ag-psd';
import type { MangaBubble, Point } from '$lib/stores/EditorTypes';
import { toFileName } from './fileName';
import { cutOut, drawSfxText, type DrawnLayer, type DrawnPage, type Picture } from './pageLayers';
import { borderOf, sfxTextOf } from './psdText';

/** A picture to put into the file at its full size. */
export interface Embedded {
	id: string;
	name: string;
	canvas: HTMLCanvasElement;
}

export function pixels({ canvas, x, y }: Picture) {
	return { canvas, left: x, top: y };
}

/**
 * The Japanese of every bubble in its place. These are pictures: as text they would need a
 * Japanese font, and Photoshop warns about missing ones even on hidden layers.
 */
export function japaneseFolder(page: DrawnPage, bubbles: [MangaBubble, string][]): Layer[] {
	const lines = bubbles.flatMap(([{ points, ja_text }, panel]): Layer[] => {
		const text = ja_text?.replace(/\s+/g, ' ').trim();
		const picture = text && cutOut(points, page, page.original);
		return picture ? [{ name: `${panel} - ${text}`, ...pixels(picture) }] : [];
	});
	if (!lines.length) return [];
	return [{ name: 'Japanese text', hidden: true, opened: false, children: lines.reverse() }];
}

/** A bubble's shape, to select it or to fill it again. */
export function outlineOf(page: DrawnPage, points: Point[]): Layer[] {
	const picture = cutOut(points, page, '#ffffff');
	if (!picture) return [];
	return [
		{
			name: 'Outline',
			hidden: true,
			...pixels(picture),
			vectorFill: { type: 'color', color: { r: 255, g: 255, b: 255 } },
			vectorMask: {
				paths: [
					{
						open: false,
						operation: 'combine',
						fillRule: 'non-zero',
						knots: points.map(({ x, y }) => ({ linked: true, points: [x, y, x, y, x, y] }))
					}
				]
			}
		}
	];
}

/** Turns the layer of a sound effect into a smart object, which stays sharp when enlarged. */
export function embed(layer: Layer, sharp: NonNullable<DrawnLayer['sharp']>, files: Embedded[]) {
	const { canvas, x, y, width, height } = sharp;
	const [right, bottom] = [x + width, y + height];
	const id = crypto.randomUUID();
	files.push({ id, canvas, name: `${toFileName(layer.name ?? '') || 'Sound effect'}.png` });
	layer.placedLayer = {
		id,
		type: 'raster',
		width: canvas.width,
		height: canvas.height,
		transform: [x, y, right, y, right, bottom, x, bottom]
	};
}

/** The same sound effect in plain letters that can be typed over. */
export function sfxCopy({ sfx }: DrawnLayer, layer: Layer): Layer[] {
	const picture = sfx && drawSfxText(sfx);
	if (!picture) return [];
	return [
		{
			name: `${layer.name} (text)`,
			hidden: true,
			protected: layer.protected,
			...pixels(picture),
			fillOpacity: sfx.opacity,
			text: sfxTextOf(sfx),
			effects: borderOf(sfx.border)
		}
	];
}

export function linkedFiles(files: Embedded[]): Promise<LinkedFile[]> {
	return Promise.all(
		files.map(async ({ id, name, canvas }) => {
			const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
			if (!png) throw new Error(`Could not save the picture of ${name}`);
			return { id, name, type: 'PNG ', data: new Uint8Array(await png.arrayBuffer()) };
		})
	);
}
