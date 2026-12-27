/** Pictures of a page at full resolution, made of its layers. */
import type { MangaPage } from '$lib/stores/EditorTypes';
import type { LayerKind } from '$lib/layers/tree';
import { drawPageLayers, flatten, type DrawnPage } from './pageLayers';
import { createStrokeCanvas } from './strokes';

/** How the finished page is combined with the original in the quality-check view. */
export type CompareView =
	| { mode: 'onion'; blendPercent: number }
	| { mode: 'split'; splitPercent: number };

/** What a picture shows: everything, everything but the lettering, or nothing but that. */
export type PictureKind = 'finished' | 'cleaned' | 'text';

const isLettering = (kind: LayerKind) => kind === 'text' || kind === 'sfx';

export function pictureOf(page: DrawnPage, what: PictureKind): HTMLCanvasElement {
	const ctx = createStrokeCanvas(page.width, page.height);
	flatten(
		ctx,
		page.layers,
		(kind) => what === 'finished' || isLettering(kind) === (what === 'text')
	);
	return ctx.canvas;
}

/** The finished page over the original, as the quality check shows it. */
export async function renderComparison(
	workspaceId: string | null,
	page: MangaPage,
	compare: CompareView
): Promise<HTMLCanvasElement> {
	const drawn = await drawPageLayers(workspaceId, page);
	const { width, height } = drawn;
	const base = createStrokeCanvas(width, height);
	base.drawImage(drawn.original, 0, 0);
	if (compare.mode === 'onion') {
		base.globalAlpha = compare.blendPercent / 100;
	} else {
		const splitX = (compare.splitPercent / 100) * width;
		base.beginPath();
		base.rect(splitX, 0, width - splitX, height);
		base.clip();
	}
	base.drawImage(pictureOf(drawn, 'finished'), 0, 0);
	return base.canvas;
}
