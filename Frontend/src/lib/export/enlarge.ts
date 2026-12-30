/** Exports at twice the size: art is enlarged, and lettering is drawn again at the larger size. */
import { apiEnlarge } from '$lib/stores/EditorApi';
import type { TypesetStyle } from '$lib/stores/EditorTypes';
import type { SfxText } from '$lib/sfx/asText';
import { createStrokeCanvas } from './strokes';
import type { Lettering } from './textLayout';

export const LARGER = 2;
/** Pages with a side longer than this are large enough. Twice that is hard to open anywhere. */
export const LARGE_PAGE = 2400;

export type Art = 'ai' | 'plain';

/** Makes a picture of a whole page this many times larger. */
export interface Enlarger {
	scale: number;
	enlarge: (page: HTMLCanvasElement, art: Art) => Promise<HTMLCanvasElement>;
}

export function enlargerFor(
	workspaceId: string | null,
	pageId: string,
	art: Art,
	signal: AbortSignal
): Enlarger {
	return {
		scale: LARGER,
		enlarge: async (page, wanted) => {
			const larger = createStrokeCanvas(page.width * LARGER, page.height * LARGER);
			larger.imageSmoothingQuality = 'high';
			let source: CanvasImageSource = page;
			if (art === 'ai' && wanted === 'ai') {
				const picture = await new Promise<Blob | null>((done) => page.toBlob(done));
				if (!picture) throw new Error('The page is empty.');
				source = await createImageBitmap(await apiEnlarge(workspaceId!, pageId, picture, signal));
			}
			larger.drawImage(source, 0, 0, larger.canvas.width, larger.canvas.height);
			return larger.canvas;
		}
	};
}

/** What the lettering functions need to draw the same at another size. */
export const scaledStyle = (style: TypesetStyle, scale: number): TypesetStyle => ({
	...style,
	letterSpacing: (style.letterSpacing ?? 0) * scale,
	outlineWidth: (style.outlineWidth ?? 2) * scale
});

export const scaledLettering = (
	{ fontSize, pieces, box, turn }: Lettering,
	scale: number
): Lettering => ({
	fontSize: fontSize * scale,
	pieces: pieces.map((p) => ({ ...p, x: p.x * scale, y: p.y * scale })),
	box: {
		x: box.x * scale,
		y: box.y * scale,
		width: box.width * scale,
		height: box.height * scale
	},
	turn: { ...turn, x: turn.x * scale, y: turn.y * scale }
});

/** The stretch and the angle stay what they are. */
export const scaledSfx = (letters: SfxText, scale: number): SfxText => ({
	...letters,
	fontSize: letters.fontSize * scale,
	spacing: letters.spacing * scale,
	leading: letters.leading * scale,
	x: letters.x * scale,
	y: letters.y * scale
});
