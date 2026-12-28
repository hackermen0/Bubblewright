import type { LayerEffectsInfo, LayerTextData } from 'ag-psd';
import type { Point } from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';
import type { Dialogue, PlainSfx } from './pageLayers';
import { getBBox } from './textLayout';
import { sfxFamily } from './pageFonts';

function colorOf(hex: string) {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
	return { r, g, b };
}

/** The text as lines that Photoshop breaks and places where the editor does. */
export function textOf({ style, lettering }: Omit<Dialogue, 'ascent'>): LayerTextData {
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

/**
 * The same lines in a box as wide as the bubble, where words that are added wrap by themselves.
 * The box is never narrower than a line, which would break it again.
 */
export function boxedTextOf(dialogue: Dialogue, points: Point[]): LayerTextData {
	const { lettering, style, ascent } = dialogue;
	const text = textOf(dialogue);
	const { pieces, box, fontSize } = lettering;
	const x = text.transform![4];
	const top = pieces[0].y - ascent;
	const bubble = getBBox(points);
	const [toLeft, toRight] = [x - bubble.x, bubble.x + bubble.width - x];
	const least = box.width + fontSize / 2;
	const half = Math.max(Math.min(toLeft, toRight), least / 2);
	const [left, right] = {
		left: [0, Math.max(toRight, least)],
		right: [-Math.max(toLeft, least), 0],
		center: [-half, half]
	}[style.textAlign];
	const bottom = Math.max(bubble.y + bubble.height, pieces[pieces.length - 1].y + fontSize / 2);
	return {
		...text,
		transform: [1, 0, 0, 1, x + left, top],
		shapeType: 'box',
		// Photopea puts the text in the wrong place if this doesn't start at 0.
		boxBounds: [0, 0, right - left, bottom - top]
	};
}

export function sfxTextOf({ letters, fontFamily, color }: PlainSfx): LayerTextData {
	const { text, fontSize, stretch, spacing, leading, angle, x, y } = letters;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const face = fonts.faceOf(sfxFamily(fontFamily), 400, false);
	return {
		text,
		transform: [cos, sin, -sin, cos, x, y],
		antiAlias: 'smooth',
		style: {
			font: { name: face.postscript },
			fontSize,
			horizontalScale: stretch,
			autoLeading: false,
			leading,
			tracking: Math.round((spacing / (fontSize * stretch)) * 1000),
			autoKerning: false,
			kerning: 0,
			fillColor: colorOf(color)
		},
		paragraphStyle: { justification: 'center' }
	};
}

export function borderOf(style: PlainSfx['border']): LayerEffectsInfo | undefined {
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
