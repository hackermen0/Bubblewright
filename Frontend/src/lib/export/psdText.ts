import type { LayerEffectsInfo, LayerTextData } from 'ag-psd';
import type { TypesetStyle } from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';
import type { Lettering } from './textLayout';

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

export function borderOf(style: TypesetStyle): LayerEffectsInfo | undefined {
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
