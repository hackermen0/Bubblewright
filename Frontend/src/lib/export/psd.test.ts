import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TYPESET_STYLE, type MangaPage, type TypesetStyle } from '$lib/stores/EditorTypes';
import { boxedTextOf, sfxTextOf, textOf } from './psdText';

import { initializeCanvas, readPsd, writePsd, type Layer } from 'ag-psd';
import { layerTree, noLayerSettings, type LayerNode, type LayerSettings } from '$lib/layers/tree';
import * as drawing from './pageLayers';
import type { Embedded } from './psdExtras';
import { psdLayers, type PsdOptions } from './psdLayouts';

const lettering = {
	fontSize: 20,
	box: { x: 100, y: 200, width: 80, height: 48 },
	pieces: [
		{ text: "LET'S", x: 110, y: 218 },
		{ text: 'GO!', x: 122, y: 242 }
	],
	turn: { x: 140, y: 224, angle: 0 }
};
const style: TypesetStyle = { ...DEFAULT_TYPESET_STYLE, fontFamily: 'Comic Neue' };

describe('textOf', () => {
	it('keeps lines, sizes and spacing', () => {
		const text = textOf({ style: { ...style, letterSpacing: 1, lineHeight: 1.2 }, lettering });
		expect(text.text).toBe("LET'S\nGO!");
		expect(text.style).toMatchObject({
			font: { name: 'ComicNeue-Regular' },
			fontSize: 20,
			leading: 24,
			tracking: 50,
			autoLeading: false
		});
		expect(text.transform).toEqual([1, 0, 0, 1, 140, 218]);
		expect(text.paragraphStyle).toEqual({ justification: 'center' });
	});

	it('starts aligned text at its edge', () => {
		const at = (textAlign: TypesetStyle['textAlign']) =>
			textOf({ style: { ...style, textAlign, letterSpacing: 0 }, lettering }).transform![4];
		expect([at('left'), at('right')]).toEqual([110, 180]);
	});

	it('uses the file of the font that is drawn', () => {
		const bold = textOf({ style: { ...style, fontWeight: 700, fontStyle: 'italic' }, lettering });
		expect(bold.style).toMatchObject({
			font: { name: 'ComicNeue-BoldItalic' },
			fauxBold: false,
			fauxItalic: false
		});
		const made = textOf({ style: { ...style, fontFamily: 'Bangers', fontWeight: 900 }, lettering });
		expect(made.style).toMatchObject({ font: { name: 'Bangers-Regular' }, fauxBold: true });
	});

	it('turns tilted text around its middle', () => {
		const turn = { ...lettering.turn, angle: Math.PI / 2 };
		const { transform } = textOf({ style, lettering: { ...lettering, turn } });
		// Its first line was 6 above the middle, which is to the right of it now.
		[0, 1, -1, 0, 146, 224].forEach((n, i) => expect(transform![i]).toBeCloseTo(n));
	});

	it('has the colour', () => {
		const { style: made } = textOf({ style: { ...style, fontColor: '#ff8000' }, lettering });
		expect(made!.fillColor).toEqual({ r: 255, g: 128, b: 0 });
	});
});

describe('boxedTextOf', () => {
	const square = (x: number, y: number, width: number, height: number) => [
		{ x, y },
		{ x: x + width, y },
		{ x: x + width, y: y + height },
		{ x, y: y + height }
	];
	const boxed = (
		points = square(80, 180, 140, 90),
		textAlign: TypesetStyle['textAlign'] = 'center'
	) =>
		boxedTextOf(
			{ style: { ...style, textAlign, letterSpacing: 0 }, lettering, ascent: 18 },
			points
		);

	it('keeps the line breaks in a box around the bubble, centred on the text', () => {
		expect(boxed()).toMatchObject({
			text: "LET'S\nGO!",
			shapeType: 'box',
			// The text is 60 from the left of the bubble and 80 from the right.
			boxBounds: [0, 0, 120, 70],
			transform: [1, 0, 0, 1, 80, 200]
		});
	});

	it('is as wide as the bubble is in the direction of tilted text', () => {
		const turn = { ...lettering.turn, angle: Math.PI / 2 };
		const { boxBounds, transform } = boxedTextOf(
			{ style: { ...style, letterSpacing: 0 }, lettering: { ...lettering, turn }, ascent: 18 },
			square(80, 124, 140, 200)
		);
		// The bubble is 200 high, and the text runs down.
		[0, 0, 200, 84].forEach((n, i) => expect(boxBounds![i]).toBeCloseTo(n));
		[0, 1, -1, 0, 164, 124].forEach((n, i) => expect(transform![i]).toBeCloseTo(n));
	});

	it('is never too narrow or low for its lines', () => {
		const { boxBounds, transform } = boxed(square(120, 205, 40, 20));
		expect(boxBounds).toEqual([0, 0, 90, 52]);
		expect(transform![4]).toBe(95);
	});

	it('starts aligned text at its edge', () => {
		const edges = (textAlign: TypesetStyle['textAlign']) => {
			const { boxBounds, transform } = boxed(undefined, textAlign);
			return [transform![4], transform![4] + boxBounds![2]];
		};
		expect(edges('left')).toEqual([110, 220]);
		expect(edges('right')).toEqual([80, 180]);
	});
});

const bang: drawing.PlainSfx = {
	letters: {
		text: 'BANG',
		fontSize: 40,
		stretch: 1.25,
		spacing: 5,
		leading: 44,
		angle: Math.PI / 2,
		x: 7,
		y: 9
	},
	fontFamily: 'Bangers',
	color: '#101010',
	opacity: 1,
	border: { outline: true, outlineColor: '#ffffff', outlineWidth: 6 }
};

it('writes a sound effect as text with its size, width and tilt', () => {
	const text = sfxTextOf(bang);
	expect(text.style).toMatchObject({
		font: { name: 'Bangers-Regular' },
		fontSize: 40,
		horizontalScale: 1.25,
		leading: 44,
		tracking: 100,
		fillColor: { r: 16, g: 16, b: 16 }
	});
	[0, 1, -1, 0, 7, 9].forEach((n, i) => expect(text.transform![i]).toBeCloseTo(n));
});

// ag-psd needs only pixel buffers when reading in Node.
initializeCanvas(
	() => {
		throw new Error('Unexpected canvas');
	},
	(width, height) =>
		({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as ImageData
);

function pixel(x: number, grey: number): drawing.Picture {
	const image = { width: 1, height: 1, data: new Uint8ClampedArray([grey, grey, grey, 255]) };
	const canvas = {
		width: 1,
		height: 1,
		getContext: () => ({ getImageData: () => image })
	} as unknown as HTMLCanvasElement;
	return { x, y: 0, canvas };
}

function sample(settings: Partial<LayerSettings> = {}, clean = true): drawing.DrawnPage {
	const page: MangaPage = {
		pageId: '1',
		originalFilename: 'page.png',
		originalUrl: 'original',
		inpaintedUrl: clean ? 'clean' : null,
		detected: true,
		panels: [{ id: 7, points: [] }],
		bubbles: [
			{ id: 1, points: [], ja_text: '', en_text: 'Go!' },
			{ id: 2, points: [], ja_text: '', en_text: 'BANG', is_sfx: true }
		],
		redrawingStrokes: [
			{ points: [], type: 'restore', brushSize: 1, brushColor: '#000', hardness: 1 }
		],
		layers: { ...noLayerSettings(), panelOf: { 1: 7, 2: 7 }, order: [1, 2], ...settings }
	};
	const draw = (node: LayerNode): drawing.DrawnLayer => {
		const result: drawing.DrawnLayer = { node, children: node.children.map(draw) };
		if (node.kind === 'text') result.text = { style, lettering, ascent: 18 };
		if (node.kind === 'inside' && clean) result.picture = pixel(1, 255);
		if (node.kind === 'text') result.picture = pixel(1, 35);
		if (node.kind === 'sfx') result.picture = pixel(2, 80);
		if (node.kind === 'cleaned' || node.kind === 'original' || node.kind === 'redrawing')
			result.picture = pixel(0, 100);
		return result;
	};
	return {
		width: 3,
		height: 1,
		layers: layerTree(page).map(draw),
		original: pixel(0, 100).canvas,
		bubbles: page.bubbles
	};
}

function roundTrip(
	page: drawing.DrawnPage,
	layout: PsdOptions['layout'] = 'simple',
	mode: PsdOptions['lettering'] = 'editable',
	dialogue: PsdOptions['dialogue'] = 'lines'
) {
	const children = psdLayers(page, { layout, lettering: mode, dialogue });
	const bytes = writePsd(
		{ width: page.width, height: page.height, children },
		{ noBackground: true }
	);
	return readPsd(bytes, { useImageData: true }).children!;
}

const names = (layers: Layer[]) => layers.map((l) => l.name);

beforeEach(() => {
	vi.spyOn(drawing, 'cutOut').mockImplementation((_, __, source) =>
		pixel(1, typeof source === 'string' ? 255 : 60)
	);
	vi.spyOn(drawing, 'drawSfxText').mockReturnValue(pixel(2, 90));
});
afterEach(() => void vi.restoreAllMocks());

describe('PSD layouts in file order', () => {
	for (const mode of ['editable', 'pictures'] as const) {
		it('keeps the simple page complete with ' + mode + ' lettering', () => {
			const layers = roundTrip(sample(), 'simple', mode);
			expect(names(layers)).toEqual([
				'Original page',
				'Cleaned page',
				'Redrawing',
				'Sound effects',
				'Text'
			]);
			expect(layers[0].hidden).toBe(true);
			expect(layers[1].mask).toBeUndefined();
			expect(layers[2].mask).toBeUndefined();
			expect(names(layers[3].children!)).toEqual(['P1 - BANG']);
			const text = layers[4].children![0];
			expect(text.name).toBe('P1 - Go!');
			expect(text.text?.text).toBe(mode === 'editable' ? "LET'S\nGO!" : undefined);
			expect(text.imageData!.data[0]).toBe(35);
		});
		it('preserves panel order, names and permissions with ' + mode + ' lettering', () => {
			const layers = roundTrip(
				sample({
					names: { 'panel-7': 'Entrance', 'text-1': 'Call' },
					hidden: ['bubble-1'],
					locked: ['panel-7']
				}),
				'panels',
				mode
			);
			expect(names(layers)).toEqual(['Original page', 'Cleaned page', 'Redrawing', 'Entrance']);
			expect(layers[3].protected?.all).toBe(true);
			const items = layers[3].children!;
			expect(names(items)).toEqual(['SFX: BANG', 'Go!']);
			expect(items[1].hidden).toBe(true);
			const isEditable = mode === 'editable';
			expect(names(items[1].children!)).toEqual(
				isEditable ? ['Bubble', 'Outline', 'Call'] : ['Bubble', 'Call']
			);
			const text = items[1].children!.at(-1)!;
			expect(text.hidden).toBe(false);
			expect(!!text.text).toBe(mode === 'editable');
			expect(layers[1].mask!.imageData!.data[4]).toBe(0);
		});
	}
	it('carries inherited visibility and locks into simple names and cuts only hidden interiors', () => {
		const layers = roundTrip(
			sample({
				hidden: ['panel-7'],
				locked: ['bubble-1'],
				names: { 'panel-7': 'Hall', 'bubble-1': 'Greeting', 'text-1': 'Line', redrawing: 'Fixes' }
			})
		);
		expect(layers[0].hidden).toBe(false);
		expect(layers[2].name).toBe('Fixes');
		for (const l of layers.slice(1, 3)) {
			const data = l.mask!.imageData!.data;
			expect([data[0], data[4], data[8]]).toEqual([255, 0, 255]);
		}
		expect(layers[4].children![0]).toMatchObject({
			name: 'Hall - Greeting - Line',
			hidden: true,
			protected: { all: true }
		});
		expect(layers[3].children![0].hidden).toBe(true);
	});
	it('hides text alone without exposing original lettering', () => {
		const layers = roundTrip(sample({ hidden: ['text-1'] }));
		expect(layers[0].hidden).toBe(true);
		expect(layers[1].mask).toBeUndefined();
		expect(layers[4].children![0].hidden).toBe(true);
	});
	it('respects a hidden original and a hidden interior independently', () => {
		const layers = roundTrip(sample({ hidden: ['inside-1', 'original'] }));
		expect(layers[0].hidden).toBe(true);
		expect(layers[1].mask).toBeDefined();
		expect(layers[3].children![0].hidden).toBe(true);
		expect(layers[5].children![0].hidden).toBe(false);
	});
	it('keeps the original on uncleaned pages and the interiors when only the clean base is hidden', () => {
		expect(roundTrip(sample({}, false))[0].hidden).toBe(false);
		const layers = roundTrip(sample({ hidden: ['cleaned'] }));
		expect(layers[0].hidden).toBe(false);
		expect(layers[1].hidden).toBe(true);
		expect(layers[3].name).toBe('Bubble interiors');
	});
	it('preserves individually named and locked bubble artwork without masking the clean base', () => {
		const layers = roundTrip(sample({ names: { 'inside-1': 'Cloud' }, locked: ['inside-1'] }));
		expect(layers[1].mask).toBeUndefined();
		expect(layers[3].children![0]).toMatchObject({ name: 'Cloud', protected: { all: true } });
	});
	it('keeps vertical text as pixels even in editable files', () => {
		const page = sample();
		page.layers[0].children[0].children[0].text!.style = { ...style, writingMode: 'vertical' };
		const text = roundTrip(page)[4].children![0];
		expect(text.text).toBeUndefined();
		expect(text.imageData!.data[0]).toBe(35);
	});
	it('bakes the border only for picture lettering', () => {
		const page = sample();
		page.layers[0].children[0].children[0].text!.style = { ...style, outline: true };
		const plain = vi.spyOn(drawing, 'drawLettering').mockReturnValue(pixel(1, 10));
		try {
			const raster = roundTrip(page, 'simple', 'pictures')[4].children![0];
			expect(raster.effects).toBeUndefined();
			expect(raster.imageData!.data[0]).toBe(35);
			const editable = roundTrip(page)[4].children![0];
			expect(editable.effects?.stroke).toHaveLength(1);
			expect(editable.imageData!.data[0]).toBe(10);
			expect(plain).toHaveBeenCalledOnce();
		} finally {
			plain.mockRestore();
		}
	});
	it('never moves a covering sound effect behind the dialogue', () => {
		const page = sample({ order: [2, 1] });
		page.layers[0].children[0].picture = pixel(1, 80);
		const group = roundTrip(page)[3];
		expect(names(group.children!)).toEqual(['P1 - Go!', 'P1 - BANG']);
	});
});

describe('what a PSD has besides the page', () => {
	/** The sample with Japanese, a real shape for its bubble and a styled sound effect. */
	function full(settings: Partial<LayerSettings> = {}) {
		const page = sample(settings);
		const [bubble, sfx] = page.bubbles;
		bubble.ja_text = '行こう！';
		bubble.points = [
			{ x: 0, y: 0 },
			{ x: 2, y: 0 },
			{ x: 2, y: 1 }
		];
		sfx.ja_text = 'バン\nバン';
		const layer = page.layers[0].children[1];
		layer.sfx = bang;
		layer.sharp = { ...pixel(2, 80), x: 1.5, y: 0.25, width: 1, height: 0.5 };
		return page;
	}

	for (const layout of ['simple', 'panels'] as const) {
		it('has the Japanese in one hidden folder on top: ' + layout, () => {
			for (const mode of ['editable', 'pictures'] as const) {
				const folder = roundTrip(full(), layout, mode).at(-1)!;
				expect(folder).toMatchObject({ name: 'Japanese text', hidden: true });
				expect(names(folder.children!)).toEqual(['P1 - バン バン', 'P1 - 行こう！']);
				expect(folder.children![0].hidden).toBe(false);
				expect(folder.children![0].imageData!.data[0]).toBe(60);
			}
		});

		it('has sound effects as smart objects with a hidden copy in letters: ' + layout, () => {
			const page = full({ locked: ['bubble-2'] });
			const files: Embedded[] = [];
			psdLayers(page, { layout, lettering: 'editable', dialogue: 'lines' }, files);
			expect(files).toHaveLength(1);
			expect(files[0].canvas).toBe(page.layers[0].children[1].sharp!.canvas);

			const layers = roundTrip(page, layout).find((l) =>
				['Sound effects', 'Panel 1'].includes(l.name!)
			)!.children!;
			const [picture, copy] = layers;
			expect(picture.placedLayer!.transform).toEqual([1.5, 0.25, 2.5, 0.25, 2.5, 0.75, 1.5, 0.75]);
			expect(picture.hidden).toBe(false);
			expect(copy.name).toBe(picture.name + ' (text)');
			expect(copy).toMatchObject({ hidden: true, protected: { all: true } });
			expect(copy.text!.text).toBe('BANG');
			expect(copy.effects?.stroke?.[0].size?.value).toBe(3);
		});

		it('keeps only pictures for other programs: ' + layout, () => {
			const files: Embedded[] = [];
			const options = { layout, lettering: 'pictures', dialogue: 'boxes' } as const;
			const all = (layers: Layer[]): Layer[] =>
				layers.flatMap((l) => [l, ...all(l.children ?? [])]);
			const layers = all(psdLayers(full(), options, files));
			expect(files).toEqual([]);
			expect(layers.filter((l) => l.text || l.placedLayer || l.vectorMask)).toEqual([]);
		});
	}

	it('has a hidden shape for every bubble, by panel', () => {
		const bubble = roundTrip(full(), 'panels')
			.find((l) => l.name === 'Panel 1')!
			.children!.at(-1)!;
		const outline = bubble.children![1];
		expect(outline).toMatchObject({ name: 'Outline', hidden: true, vectorFill: { type: 'color' } });
		const corners = outline.vectorMask!.paths[0].knots.map(({ points }) => points.slice(2, 4));
		[
			[0, 0],
			[2, 0],
			[2, 1]
		].forEach(([x, y], i) => {
			expect(corners[i][0]).toBeCloseTo(x, 3);
			expect(corners[i][1]).toBeCloseTo(y, 3);
		});
	});

	it('writes dialogue in boxes when asked to', () => {
		const text = roundTrip(full(), 'simple', 'editable', 'boxes').find((l) => l.name === 'Text')!
			.children![0].text!;
		expect(text.shapeType).toBe('box');
		expect(text.text).toBe("LET'S\nGO!");
	});
});
