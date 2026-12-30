/**
 * The layers of a page as a tree, from top to bottom. The Layers panel shows it, the canvas and
 * the pictures follow it, and Photoshop files are made of it, so all of them agree.
 */
import type { MangaBubble, MangaPage } from '$lib/stores/EditorTypes';
import { getBBox } from '$lib/export/textLayout';
import { contains, panelHolding } from './panels';

/** What the user changed. Everything else follows from the page. */
export interface LayerSettings {
	/** Keys of layers whose eye or lock is off or on. What is inside them follows. */
	hidden: string[];
	locked: string[];
	names: Record<string, string>;
	/** The panel of each bubble that was moved by hand, or 0 for none. */
	panelOf: Record<string, number>;
	/** Bubbles from top to bottom, once one was moved. */
	order: number[];
}

export const noLayerSettings = (): LayerSettings => ({
	hidden: [],
	locked: [],
	names: {},
	panelOf: {},
	order: []
});

export type LayerKind =
	| 'panel'
	| 'outside'
	| 'bubble'
	| 'sfx'
	| 'text'
	| 'inside'
	| 'redrawing'
	| 'cleaned'
	| 'original';

export interface LayerNode {
	key: string;
	kind: LayerKind;
	name: string;
	/** Of the panel or bubble. */
	id: number;
	/** Its own eye and lock. */
	hidden: boolean;
	locked: boolean;
	/** The same with those of the layers it is in. */
	isHidden: boolean;
	isLocked: boolean;
	children: LayerNode[];
}

const LONGEST_NAME = 60;

/** What someone would call a bubble: by what it says. */
export function bubbleName(bubble: MangaBubble): string {
	const text = (bubble.en_text?.trim() || bubble.ja_text?.trim() || '').replace(/\s+/g, ' ');
	const letters = [...text];
	const short =
		letters.length > LONGEST_NAME ? `${letters.slice(0, LONGEST_NAME - 1).join('')}…` : text;
	if (bubble.is_sfx) return short ? `SFX: ${short}` : 'Empty sound effect';
	return short || 'Empty bubble';
}

/** Where reading a panel starts is its top right corner. */
function byReading(a: MangaBubble, b: MangaBubble): number {
	const late = ({ points }: MangaBubble) => {
		const box = getBBox(points);
		return box.y + box.height / 2 - (box.x + box.width / 2);
	};
	return late(a) - late(b);
}

/** The bubbles of each panel, and under 0 those in none. */
export function bubblesByPanel(page: MangaPage): Map<number, MangaBubble[]> {
	const { order, panelOf } = page.layers;
	const panels = page.panels ?? [];
	const groups = new Map<number, MangaBubble[]>(
		[...panels.map((p) => p.id), 0].map((id) => [id, []])
	);
	const place = (bubble: MangaBubble) => {
		const at = order.indexOf(bubble.id);
		return at < 0 ? order.length : at;
	};
	for (const bubble of [...page.bubbles].sort((a, b) => place(a) - place(b) || byReading(a, b))) {
		const chosen = panelOf[bubble.id];
		const id = groups.has(chosen) ? chosen : panelHolding(bubble.points, panels);
		groups.get(id)!.push(bubble);
	}
	return groups;
}

export function layerTree(page: MangaPage): LayerNode[] {
	const { hidden, locked, names } = page.layers;

	function node(
		key: string,
		kind: LayerKind,
		name: string,
		inside?: LayerNode,
		id = 0,
		children: (self: LayerNode) => LayerNode[] = () => []
	): LayerNode {
		const own = { hidden: hidden.includes(key), locked: locked.includes(key) };
		const self: LayerNode = {
			key,
			kind,
			name: names[key] || name,
			id,
			...own,
			isHidden: own.hidden || !!inside?.isHidden,
			isLocked: own.locked || !!inside?.isLocked,
			children: []
		};
		self.children = children(self);
		return self;
	}

	const bubbleNode = (bubble: MangaBubble, panel: LayerNode) =>
		bubble.is_sfx
			? node(`bubble-${bubble.id}`, 'sfx', bubbleName(bubble), panel, bubble.id)
			: node(`bubble-${bubble.id}`, 'bubble', bubbleName(bubble), panel, bubble.id, (self) => [
					node(`text-${bubble.id}`, 'text', 'Text', self, bubble.id),
					node(`inside-${bubble.id}`, 'inside', 'Bubble', self, bubble.id)
				]);

	const groups = bubblesByPanel(page);
	const within = (id: number) => (self: LayerNode) =>
		groups.get(id)!.map((bubble) => bubbleNode(bubble, self));
	const tree = (page.panels ?? []).map(({ id }, i) =>
		node(`panel-${id}`, 'panel', `Panel ${i + 1}`, undefined, id, within(id))
	);
	if (groups.get(0)!.length) {
		tree.push(node('outside', 'outside', 'Not in a panel', undefined, 0, within(0)));
	}
	if (page.redrawingStrokes.length) tree.push(node('redrawing', 'redrawing', 'Redrawing'));
	if (page.inpaintedUrl) tree.push(node('cleaned', 'cleaned', 'Cleaned page'));
	tree.push(node('original', 'original', 'Original page'));
	return tree;
}

/** Every layer by its key. */
export function byKey(tree: LayerNode[]): Map<string, LayerNode> {
	return new Map(tree.flatMap((n) => [[n.key, n] as const, ...byKey(n.children)]));
}

/** The layer with a bubble's lettering, and the one with the bubble itself. */
export const textKey = ({ id, is_sfx }: MangaBubble) => `${is_sfx ? 'bubble' : 'text'}-${id}`;
export const insideKey = ({ id, is_sfx }: MangaBubble) => `${is_sfx ? 'bubble' : 'inside'}-${id}`;

/**
 * The bubbles that show the original again, because they are hidden. Not those the user painted
 * in: the original would cover that work.
 */
export function bubblesShowingOriginal(page: MangaPage, nodes: Map<string, LayerNode>) {
	const strokes = nodes.get('redrawing')?.isHidden ? [] : page.redrawingStrokes;
	const isPainted = (bubble: MangaBubble) =>
		strokes.some(({ points }) => points.some((point) => contains(bubble.points, point)));
	const shown = page.bubbles.filter(
		(b) => !b.is_sfx && nodes.get(insideKey(b))?.isHidden && !isPainted(b)
	);
	return new Set(shown.map((b) => b.id));
}

export function renameLayer(settings: LayerSettings, key: string, name: string) {
	const { [key]: _, ...others } = settings.names;
	settings.names = name.trim() ? { ...others, [key]: name.trim().slice(0, 300) } : others;
}

export function toggleLayer(settings: LayerSettings, what: 'hidden' | 'locked', key: string) {
	const keys = settings[what];
	settings[what] = keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
}

/** Takes out what was said about layers that are gone: a new one may get the same number. */
export function forgetLayers(settings: LayerSettings, isGone: (key: string) => boolean) {
	settings.hidden = settings.hidden.filter((key) => !isGone(key));
	settings.locked = settings.locked.filter((key) => !isGone(key));
	settings.names = Object.fromEntries(
		Object.entries(settings.names).filter(([key]) => !isGone(key))
	);
	settings.panelOf = Object.fromEntries(
		Object.entries(settings.panelOf).filter(
			([bubble, panel]) => !isGone(`bubble-${bubble}`) && !isGone(`panel-${panel}`)
		)
	);
	settings.order = settings.order.filter((id) => !isGone(`bubble-${id}`));
}

export function forgetBubbles(settings: LayerSettings, isGone: (id: number) => boolean) {
	forgetLayers(settings, (key) => {
		const [, kind, id] = key.match(/^(bubble|text|inside)-(\d+)$/) ?? [];
		return Boolean(kind) && isGone(Number(id));
	});
}

/** Whether something dragged can be dropped there, and on which side or inside of it. */
export type Place = 'before' | 'after' | 'into';

const isBubble = (node?: LayerNode) => node?.kind === 'bubble' || node?.kind === 'sfx';
const isGroup = (node?: LayerNode) => node?.kind === 'panel' || node?.kind === 'outside';

export function canMove(moved?: LayerNode, target?: LayerNode): boolean {
	if (!moved || !target || moved.key === target.key) return false;
	if (moved.kind === 'panel') return target.kind === 'panel';
	return isBubble(moved) && (isBubble(target) || isGroup(target));
}

/** Moves a panel next to another, or a bubble next to another or into a panel. */
export function moveLayer(page: MangaPage, key: string, target: string, place: Place) {
	const nodes = byKey(layerTree(page));
	const [moved, to] = [nodes.get(key), nodes.get(target)];
	if (!moved || !to || !canMove(moved, to)) return;

	if (moved.kind === 'panel') {
		const panel = page.panels!.find((p) => p.id === moved.id)!;
		const others = page.panels!.filter((p) => p !== panel);
		const at = others.findIndex((p) => p.id === to.id) + (place === 'before' ? 0 : 1);
		page.panels = others.toSpliced(at, 0, panel);
		return;
	}

	const groups = bubblesByPanel(page);
	// The end of a panel is after its last bubble, wherever the others are in the list.
	const ids = new Map([...groups].map(([id, bubbles]) => [id, bubbles.map((b) => b.id)]));
	for (const [id, inside] of ids)
		ids.set(
			id,
			inside.filter((other) => other !== moved.id)
		);
	const panel = isGroup(to) ? to.id : [...ids].find(([, inside]) => inside.includes(to.id))![0];
	const inside = ids.get(panel)!;
	const at = isGroup(to) ? inside.length : inside.indexOf(to.id) + (place === 'before' ? 0 : 1);
	ids.set(panel, inside.toSpliced(at, 0, moved.id));
	page.layers.panelOf = { ...page.layers.panelOf, [moved.id]: panel };
	page.layers.order = [...ids.values()].flat();
}
