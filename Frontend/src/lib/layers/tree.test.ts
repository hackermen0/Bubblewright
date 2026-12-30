import { describe, expect, it } from 'vitest';
import type { MangaBubble, MangaPage, Point } from '$lib/stores/EditorTypes';
import { crosses, cutPanel, insertPanel, panelHolding } from './panels';
import {
	bubbleName,
	bubblesShowingOriginal,
	byKey,
	forgetBubbles,
	layerTree,
	moveLayer,
	noLayerSettings,
	renameLayer,
	toggleLayer,
	type LayerNode
} from './tree';

const rect = (x: number, y: number, w: number, h: number): Point[] => [
	{ x, y },
	{ x: x + w, y },
	{ x: x + w, y: y + h },
	{ x, y: y + h }
];

const bubble = (id: number, points: Point[], en_text = '', is_sfx = false): MangaBubble => ({
	id,
	points,
	ja_text: '',
	en_text,
	is_sfx
});

/** Two panels next to each other, the right one first. */
function newPage(): MangaPage {
	return {
		pageId: '1',
		originalFilename: 'one.png',
		originalUrl: '/one.png',
		inpaintedUrl: '/clean.png',
		detected: true,
		redrawingStrokes: [],
		layers: noLayerSettings(),
		panels: [
			{ id: 1, points: rect(200, 0, 200, 300) },
			{ id: 2, points: rect(0, 0, 190, 300) }
		],
		bubbles: [
			bubble(1, rect(210, 200, 50, 50), 'Later'),
			bubble(2, rect(340, 10, 50, 50), 'First'),
			bubble(3, rect(20, 20, 60, 60), 'flinch', true),
			bubble(4, rect(0, 400, 80, 80), 'Below')
		]
	};
}

const outline = (nodes: LayerNode[]): unknown[] =>
	nodes.map((n) => (n.children.length ? [n.name, outline(n.children)] : n.name));

describe('bubblesShowingOriginal', () => {
	const shownOn = (page: MangaPage) => [...bubblesShowingOriginal(page, byKey(layerTree(page)))];
	const stroke = (x: number, y: number): MangaPage['redrawingStrokes'][number] => ({
		points: [{ x, y }],
		brushSize: 9,
		brushColor: '#ffffff',
		type: 'magic-eraser'
	});

	it('is where a bubble is hidden, also with its panel, but not where only its text is', () => {
		const page = newPage();
		expect(shownOn(page)).toEqual([]);
		page.layers.hidden = ['bubble-4', 'panel-1', 'text-2', 'bubble-3'];
		expect(shownOn(page)).toEqual([1, 2, 4]);
	});

	it('never covers what the user painted in a hidden bubble, unless the strokes are hidden', () => {
		const page = newPage();
		page.layers.hidden = ['bubble-1', 'bubble-4'];
		page.redrawingStrokes = [stroke(230, 220)];
		expect(shownOn(page)).toEqual([4]);
		page.layers.hidden.push('redrawing');
		expect(shownOn(page)).toEqual([1, 4]);
	});
});

describe('layerTree', () => {
	it('puts bubbles in the panel that holds them, in reading order', () => {
		const parts = ['Text', 'Bubble'];
		expect(outline(layerTree(newPage()))).toEqual([
			[
				'Panel 1',
				[
					['First', parts],
					['Later', parts]
				]
			],
			['Panel 2', ['SFX: flinch']],
			['Not in a panel', [['Below', parts]]],
			'Cleaned page',
			'Original page'
		]);
	});

	it('has only the layers there are', () => {
		const page = { ...newPage(), inpaintedUrl: null, bubbles: [], panels: undefined };
		expect(outline(layerTree(page))).toEqual(['Original page']);
	});

	it('hides and locks what is in a hidden or locked layer', () => {
		const page = newPage();
		toggleLayer(page.layers, 'hidden', 'panel-1');
		toggleLayer(page.layers, 'locked', 'bubble-2');
		const nodes = byKey(layerTree(page));
		expect(nodes.get('text-2')).toMatchObject({ hidden: false, isHidden: true, isLocked: true });
		expect(nodes.get('text-1')).toMatchObject({ isHidden: true, isLocked: false });
		expect(nodes.get('bubble-3')).toMatchObject({ isHidden: false, isLocked: false });
		toggleLayer(page.layers, 'hidden', 'panel-1');
		expect(byKey(layerTree(page)).get('text-2')!.isHidden).toBe(false);
	});

	it('takes a name of its own, and the usual one back', () => {
		const page = newPage();
		renameLayer(page.layers, 'panel-1', ' Opening ');
		expect(layerTree(page)[0].name).toBe('Opening');
		renameLayer(page.layers, 'panel-1', ' ');
		expect(layerTree(page)[0].name).toBe('Panel 1');
		expect(page.layers.names).toEqual({});
	});

	it('names bubbles by their text', () => {
		expect(bubbleName(bubble(1, [], 'Two\nlines'))).toBe('Two lines');
		expect(bubbleName({ ...bubble(1, []), ja_text: '竜児' })).toBe('竜児');
		expect(bubbleName(bubble(1, [], '', true))).toBe('Empty sound effect');
		expect([...bubbleName(bubble(1, [], 'long '.repeat(40)))]).toHaveLength(60);
	});
});

describe('moveLayer', () => {
	const names = (page: MangaPage, panel: number) =>
		layerTree(page)[panel].children.map((n) => n.id);

	it('moves a bubble within its panel and to another', () => {
		const page = newPage();
		moveLayer(page, 'bubble-1', 'bubble-2', 'before');
		expect(names(page, 0)).toEqual([1, 2]);
		moveLayer(page, 'bubble-4', 'bubble-2', 'before');
		expect(names(page, 0)).toEqual([1, 4, 2]);
		moveLayer(page, 'bubble-1', 'panel-2', 'into');
		expect([names(page, 0), names(page, 1)]).toEqual([
			[4, 2],
			[3, 1]
		]);
	});

	it('reorders panels, whose bubbles go with them', () => {
		const page = newPage();
		moveLayer(page, 'panel-1', 'panel-2', 'after');
		expect(page.panels!.map((p) => p.id)).toEqual([2, 1]);
		expect(names(page, 1)).toEqual([2, 1]);
	});

	it('refuses what makes no sense', () => {
		const page = newPage();
		const before = JSON.stringify(page);
		moveLayer(page, 'panel-1', 'bubble-3', 'after');
		moveLayer(page, 'bubble-1', 'original', 'before');
		moveLayer(page, 'text-1', 'panel-2', 'into');
		moveLayer(page, 'bubble-1', 'bubble-1', 'after');
		expect(JSON.stringify(page)).toBe(before);
	});

	it('looks at the shapes again when the chosen panel is gone', () => {
		const page = newPage();
		moveLayer(page, 'bubble-1', 'panel-2', 'into');
		page.panels = page.panels!.filter((p) => p.id === 1);
		expect(names(page, 0)).toContain(1);
	});
});

it('forgets a deleted bubble, so that a new one with its number starts fresh', () => {
	const page = newPage();
	toggleLayer(page.layers, 'hidden', 'text-1');
	toggleLayer(page.layers, 'locked', 'bubble-1');
	toggleLayer(page.layers, 'locked', 'panel-1');
	renameLayer(page.layers, 'bubble-1', 'Mine');
	moveLayer(page, 'bubble-1', 'panel-2', 'into');
	forgetBubbles(page.layers, (id) => id === 1);
	const { order, ...rest } = page.layers;
	expect(rest).toEqual({ ...noLayerSettings(), locked: ['panel-1'], order: undefined });
	expect(order).not.toContain(1);
});

describe('panels', () => {
	it('gives a bubble across a border to the panel with most of it', () => {
		const { panels } = newPage();
		expect(panelHolding(rect(150, 50, 80, 40), panels!)).toBe(2);
		expect(panelHolding(rect(180, 50, 80, 40), panels!)).toBe(1);
		expect(panelHolding(rect(100, 290, 60, 200), panels!)).toBe(0);
	});

	it('cuts along any line, and reads the right part first', () => {
		const [right, left] = cutPanel(rect(0, 0, 100, 50), { x: 40, y: -10 }, { x: 40, y: 60 })!;
		expect(Math.min(...right.map((p) => p.x))).toBe(40);
		expect(Math.max(...left.map((p) => p.x))).toBe(40);
		const slanted = cutPanel(rect(0, 0, 100, 100), { x: 0, y: 40 }, { x: 100, y: 60 })!;
		expect(slanted[0]).toHaveLength(4);
		expect(Math.max(...slanted[0].map((p) => p.y))).toBe(60);
		expect(cutPanel(rect(0, 0, 100, 50), { x: 200, y: 0 }, { x: 200, y: 50 })).toBeNull();
	});

	it('only cuts what the line reaches across', () => {
		const shape = rect(100, 100, 200, 100);
		const line = (x: number, y0: number, y1: number) => crosses(shape, { x, y: y0 }, { x, y: y1 });
		expect([
			line(150, 90, 210),
			line(150, 105, 190),
			line(150, 100, 140),
			line(50, 90, 210)
		]).toEqual([true, true, false, false]);
	});

	it('inserts a new one where it is read', () => {
		const panels = newPage().panels!;
		insertPanel(panels, rect(0, 310, 400, 100));
		insertPanel(panels, rect(-100, 0, 90, 300));
		expect(panels.map((p) => p.id)).toEqual([1, 2, 4, 3]);
	});
});
