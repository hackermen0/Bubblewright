/** Writes a page as a Photoshop file with the same layers as the Layers panel. */
import type { Layer, LayerEffectsInfo, LayerTextData, Psd } from 'ag-psd';
import type { TypesetStyle } from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';
import { drawLettering, type DrawnLayer, type DrawnPage } from './pageLayers';
import { pictureOf } from './renderPage';
import { createStrokeCanvas } from './strokes';
import type { Lettering } from './textLayout';

export async function pageToPsd(page: DrawnPage): Promise<Blob> {
	const { writePsd } = await import('ag-psd'); // large, and only needed here
	const buffer = writePsd(psdOf(page), { noBackground: true, generateThumbnail: true });
	return new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
}

export function psdOf(page: DrawnPage): Psd {
	return {
		width: page.width,
		height: page.height,
		// What programs show that don't read layers
		canvas: pictureOf(page, 'finished'),
		children: page.layers.toReversed().map(layerOf),
		// With this many, a point is a pixel, so sizes of text are what they are in the editor
		imageResources: {
			resolutionInfo: {
				horizontalResolution: 72,
				horizontalResolutionUnit: 'PPI',
				widthUnit: 'Inches',
				verticalResolution: 72,
				verticalResolutionUnit: 'PPI',
				heightUnit: 'Inches'
			}
		}
	};
}

function layerOf(drawn: DrawnLayer): Layer {
	const { node, children, picture, without, text } = drawn;
	const layer: Layer = {
		name: node.name,
		hidden: node.hidden,
		...(node.locked && {
			protected: { transparency: true, composite: true, position: true, all: true }
		})
	};
	if (children.length || node.kind === 'panel' || node.kind === 'outside') {
		// Photoshop's list starts at the bottom.
		layer.children = children.toReversed().map(layerOf);
		layer.opened = node.kind !== 'bubble';
		return layer;
	}
	// Photoshop files with vertical text from other programs may not open, so that stays a picture.
	if (text && text.style.writingMode !== 'vertical' && text.lettering.pieces.length) {
		// The border is an effect there, so it must not be in the picture of the text as well.
		const plain = drawLettering(text.lettering, { ...text.style, outline: false })!;
		return { ...layer, ...at(plain), text: textOf(text), effects: borderOf(text.style) };
	}
	if (picture) Object.assign(layer, at(picture));
	if (without) {
		const mask = createStrokeCanvas(without.width, without.height);
		mask.fillStyle = 'white';
		mask.fillRect(0, 0, without.width, without.height);
		mask.drawImage(without, 0, 0); // filled with black
		layer.mask = { top: 0, left: 0, defaultColor: 255, canvas: mask.canvas };
	}
	return layer;
}

const at = ({ canvas, x, y }: { canvas: HTMLCanvasElement; x: number; y: number }) => ({
	canvas,
	left: x,
	top: y
});

function colorOf(hex: string) {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
	return { r, g, b };
}

/** The text as lines that Photoshop breaks and places where the editor does. */
export function textOf({
	style,
	lettering
}: {
	style: TypesetStyle;
	lettering: Lettering;
}): LayerTextData {
	const { fontSize, pieces, box } = lettering;
	const spacing = style.letterSpacing ?? 0;
	const { textAlign } = style;
	const x =
		textAlign === 'left'
			? pieces.reduce((least, p) => Math.min(least, p.x), Infinity)
			: textAlign === 'right'
				? box.x + box.width - spacing / 2
				: box.x + box.width / 2;
	const face = fonts.faceOf(
		style.fontFamily,
		Number(style.fontWeight) || (style.fontWeight === 'bold' ? 700 : 400),
		style.fontStyle === 'italic'
	);
	return {
		text: pieces.map((p) => p.text).join('\n'),
		transform: [1, 0, 0, 1, x, pieces[0].y],
		antiAlias: 'smooth',
		style: {
			font: { name: face.postscript },
			fontSize,
			fauxBold: face.isBoldened,
			fauxItalic: face.isSlanted,
			autoLeading: false,
			leading: fontSize * style.lineHeight,
			tracking: Math.round((spacing / fontSize) * 1000),
			autoKerning: false,
			kerning: 0,
			fillColor: colorOf(style.fontColor)
		},
		paragraphStyle: { justification: textAlign }
	};
}

function borderOf(style: TypesetStyle): LayerEffectsInfo | undefined {
	if (!style.outline) return undefined;
	// Half of it is behind the letters.
	const size = Math.max(1, Math.round((style.outlineWidth ?? 2) / 2));
	return {
		stroke: [
			{
				present: true,
				showInDialog: true,
				enabled: true,
				size: { units: 'Pixels', value: size },
				position: 'outside',
				fillType: 'color',
				blendMode: 'normal',
				opacity: 1,
				color: colorOf(style.outlineColor ?? '#ffffff')
			}
		]
	};
}
