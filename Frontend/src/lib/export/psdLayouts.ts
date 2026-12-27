import type { Layer } from 'ag-psd';
import { drawLettering, type DrawnLayer, type DrawnPage, type Picture } from './pageLayers';
import { borderOf, textOf } from './psdText';

export interface PsdOptions {
	layout: 'simple' | 'panels';
	lettering: 'editable' | 'pictures';
}

function pixels({ canvas, x, y }: Picture) {
	return { canvas, left: x, top: y };
}

function layerOf({ node, text, picture }: DrawnLayer, options: PsdOptions): Layer {
	const simple = options.layout === 'simple';
	const layer: Layer = {
		name: node.name,
		hidden: simple ? node.isHidden : node.hidden
	};
	if (simple ? node.isLocked : node.locked) {
		layer.protected = { transparency: true, composite: true, position: true, all: true };
	}
	// Photoshop rotated the vertical sample sideways on Update.
	if (
		options.lettering === 'editable' &&
		text &&
		text.style.writingMode !== 'vertical' &&
		text.lettering.pieces.length
	) {
		// A stroke effect supplies the border, so leave it out of the cached picture.
		const plain = text.style.outline
			? drawLettering(text.lettering, { ...text.style, outline: false })
			: picture;
		if (plain)
			return { ...layer, ...pixels(plain), text: textOf(text), effects: borderOf(text.style) };
	}
	if (picture) Object.assign(layer, pixels(picture));
	return layer;
}

/** Use the already divided interiors. Even a white bubble needs a black hole in the mask. */
function maskOf({ width, height }: DrawnPage, insides: Picture[]): Layer['mask'] {
	if (!insides.length) return;
	const data = new Uint8ClampedArray(width * height * 4).fill(255);
	for (const { canvas, x, y } of insides) {
		const source = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
		for (let row = 0; row < canvas.height; row++) {
			let dest = ((y + row) * width + x) * 4;
			let alpha = row * canvas.width * 4 + 3;
			for (let col = 0; col < canvas.width; col++, dest += 4, alpha += 4) {
				if (source[alpha]) data[dest] = data[dest + 1] = data[dest + 2] = 255 - source[alpha];
			}
		}
	}
	return { top: 0, left: 0, defaultColor: 255, imageData: { width, height, data } };
}

function byPanel(drawn: DrawnLayer, options: PsdOptions): Layer {
	const layer = layerOf(drawn, options);
	if (drawn.children.length || drawn.node.kind === 'panel' || drawn.node.kind === 'outside') {
		layer.children = drawn.children.toReversed().map((child) => byPanel(child, options));
		layer.opened = drawn.node.kind !== 'bubble';
	}
	return layer;
}

function overlaps(a: Picture, b: Picture) {
	const x = Math.max(a.x, b.x),
		y = Math.max(a.y, b.y);
	const width = Math.min(a.x + a.canvas.width, b.x + b.canvas.width) - x;
	const height = Math.min(a.y + a.canvas.height, b.y + b.canvas.height) - y;
	if (width <= 0 || height <= 0) return false;
	const region = (p: Picture) =>
		p.canvas.getContext('2d')!.getImageData(x - p.x, y - p.y, width, height).data;
	const first = region(a),
		second = region(b);
	for (let i = 3; i < first.length; i += 4) if (first[i] && second[i]) return true;
	return false;
}

function simpleFolders(groups: DrawnLayer[], options: PsdOptions): Layer[] {
	const dialogue: Layer[] = [],
		effects: Layer[] = [];
	const ordered: Layer[] = [];
	const above: Picture[] = [];
	let interleaved = false;
	for (const [index, group] of groups.entries()) {
		const panel = group.node.name === `Panel ${index + 1}` ? `P${index + 1}` : group.node.name;
		for (const item of group.children) {
			const sfx = item.node.kind === 'sfx';
			const drawn = sfx ? item : item.children.find((c) => c.node.kind === 'text')!;
			const layer = layerOf(drawn, options);
			const name = sfx ? item.node.name.replace(/^SFX: /, '') : item.node.name;
			const extra = !sfx && drawn.node.name !== 'Text' ? ' - ' + drawn.node.name : '';
			layer.name = `${panel} - ${name}${extra}`;
			ordered.push(layer);
			if (sfx) {
				effects.push(layer);
				if (drawn.picture) above.push(drawn.picture);
			} else {
				dialogue.push(layer);
				const picture = drawn.picture;
				if (picture && above.some((fx) => overlaps(fx, picture))) interleaved = true;
			}
		}
	}
	// Sorting into two folders would put the dialogue on top of a covering effect.
	if (interleaved)
		return [{ name: 'Text and sound effects', opened: true, children: ordered.reverse() }];
	const folders: Layer[] = [];
	if (effects.length) folders.push({ name: 'Sound effects', children: effects.reverse() });
	if (dialogue.length) folders.push({ name: 'Text', opened: true, children: dialogue.reverse() });
	return folders;
}

/** The editor lists layers top first, ag-psd starts at the bottom. */
export function psdLayers(page: DrawnPage, options: PsdOptions): Layer[] {
	const simple = options.layout === 'simple';
	const groups = page.layers.filter((l) => l.node.kind === 'panel' || l.node.kind === 'outside');
	const insides = groups.flatMap((g) =>
		g.children.flatMap((b) => b.children.filter((c) => c.node.kind === 'inside'))
	);
	const holes = insides.flatMap((l) =>
		l.picture && (!simple || l.node.isHidden) ? [l.picture] : []
	);
	const mask = maskOf(page, holes);
	const cleaned = page.layers.find((l) => l.node.kind === 'cleaned');
	const result: Layer[] = [];
	for (const drawn of page.layers.toReversed()) {
		const kind = drawn.node.kind;
		if (kind === 'panel' || kind === 'outside') {
			if (!simple) result.push(byPanel(drawn, options));
			continue;
		}
		const layer = layerOf(drawn, options);
		if (kind === 'original') {
			if (simple && cleaned && !cleaned.node.isHidden && !mask) layer.hidden = true;
		} else if (mask) layer.mask = mask;
		result.push(layer);
	}
	if (simple) {
		// A hidden base can still have visible interiors. Keep individually customised
		// interiors too, so their own eye, lock or name isn't lost when folders go away.
		const separate = insides.filter(
			({ node, picture }) =>
				picture && (cleaned?.node.isHidden || node.hidden || node.locked || node.name !== 'Bubble')
		);
		if (separate.length)
			result.push({
				name: 'Bubble interiors',
				children: separate.reverse().map((l) => layerOf(l, options))
			});
		result.push(...simpleFolders(groups, options));
	}
	return result;
}
