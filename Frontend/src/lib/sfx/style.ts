/** Choosing and changing how a sound effect is lettered. */
import {
	DEFAULT_TYPESET_STYLE,
	type MangaBubble,
	type SfxStyle,
	type TypesetStyle
} from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';

/** What the server measured for one sound effect. */
export interface MeasuredSfx {
	id: number;
	/** A caption is ordinary text set over the artwork. */
	kind: 'sfx' | 'caption';
	confident: boolean;
	style: SfxStyle;
}

/** A sound has fewer words than this; more are a sentence set over the artwork. */
const SENTENCE = 6;

export type SfxEdges = NonNullable<SfxStyle['edges']>;
export type SfxFill = 'black' | 'dots' | 'grey' | 'white' | 'clear';

/** Up to which thickness of strokes, as a share of the letters' size, fonts suit an effect. */
type Fonts = [thickness: number, ...fonts: string[]][];

const SMOOTH: Fonts = [
	[0.06, 'Reenie Beanie'],
	[0.09, 'Kid Kosmic', 'Patrick Hand'],
	[0.12, 'Gochi Hand'],
	[0.16, 'Caveat Brush'],
	[0.25, 'Badaboom BB', 'Bangers'],
	[Infinity, 'Titan One']
];
const ROUGH: Fonts = [
	[0.1, 'Protest Revolution'],
	[0.15, 'Sedgwick Ave Display'],
	[Infinity, 'Damn Noisy Kids', 'Permanent Marker']
];
// These need thick strokes, or there is no room for their fill.
const OUTLINED: Fonts = [
	[0.3, 'Komika Axis', 'Luckiest Guy'],
	[Infinity, 'Titan One']
];

/** A font for a sound effect drawn like this: the user's own, or else a free one. */
export function pickSfxFont(style: SfxStyle): string {
	if (style.fill === 'clear') return 'Sniglet';
	const isOutlined = style.fill !== 'solid' && style.outline > 0;
	if (isOutlined && style.roughness > 0.35) return 'Chewy';
	const choice = isOutlined ? OUTLINED : style.roughness >= 0.2 ? ROUGH : SMOOTH;
	const thickness = style.stroke / letterSize(style);
	const [, ...suitable] = choice.find(([most]) => thickness <= most)!;
	return fonts.first(...suitable);
}

/** The words as they are lettered. */
export function withCapitals(text: string, capitals: SfxStyle['capitals']): string {
	if (capitals !== 'first') return text.toUpperCase();
	return text
		.toLowerCase()
		.replace(
			/(^|\s)(\P{L}*)(\p{L})/gu,
			(_, gap, marks, letter) => gap + marks + letter.toUpperCase()
		);
}

function letterSize(style: SfxStyle): number {
	return Math.max(...style.spine.map((p) => p.size), 1);
}

export function currentFill(style: SfxStyle): SfxFill {
	if (style.fill === 'solid') return 'black';
	if (style.fill === 'hollow') return 'white';
	if (style.fill === 'clear') return 'clear';
	return style.dotPitch > 0 ? 'dots' : 'grey';
}

/** The changes that give a style another fill, with an outline where it needs one. */
export function withFill(style: SfxStyle, fill: SfxFill): Partial<SfxStyle> {
	if (fill === 'black') return { fill: 'solid', tone: 0 };
	const outline = style.outline || Math.round(Math.max(1.5, 0.05 * letterSize(style)) * 2) / 2;
	if (fill === 'white') return { fill: 'hollow', tone: 255, outline };
	if (fill === 'clear') {
		const dotPitch = style.fill === 'clear' ? style.dotPitch : 0;
		return { fill: 'clear', tone: 255, tint: style.tint ?? 0, dotPitch, outline };
	}
	const tone = style.fill === 'tone' ? style.tone : 170;
	return { fill: 'tone', tone, outline, dotPitch: fill === 'dots' ? style.dotPitch || 4 : 0 };
}

/** The changes that give a style other edges, rough enough to see them. */
export function withEdges(style: SfxStyle, edges: SfxEdges): Partial<SfxStyle> {
	return { edges, roughness: edges === 'wavy' ? style.roughness : Math.max(style.roughness, 0.4) };
}

/**
 * The typesetting that matches a measured sound effect. Captions get plain text
 * with a white border, and sentences stay as they are, unless the user asked for this
 * one in particular.
 */
export function matchedTypeset(
	bubble: MangaBubble,
	measured: MeasuredSfx,
	asked: boolean
): TypesetStyle {
	const typeset = { ...(bubble.typeset ?? DEFAULT_TYPESET_STYLE) };
	if (measured.kind === 'caption' && !asked) {
		return { ...typeset, sfx: null, outline: true, outlineColor: '#ffffff' };
	}
	const words = bubble.en_text.trim().split(/\s+/).length;
	if (words >= SENTENCE && !typeset.sfx && !asked) return typeset;
	const sfx = { ...measured.style };
	// Bubbly see-through letters are rarely all capitals. In a column, small ones look lost.
	if (sfx.fill === 'clear' && !sfx.vertical) sfx.capitals = 'first';
	return { ...typeset, sfx, fontFamily: pickSfxFont(sfx) };
}

/** One text's look on another, which stays where it is and as tilted as it is. Sound effects also keep their shape. */
export function withLookOf(typeset: TypesetStyle | undefined, source: TypesetStyle): TypesetStyle {
	if (!source.sfx || !typeset?.sfx) {
		return {
			...source,
			offsetX: typeset?.offsetX ?? 0,
			offsetY: typeset?.offsetY ?? 0,
			tilt: typeset?.tilt
		};
	}
	const { fill, tone, dotPitch, tint, outline, edge, roughness, edges, capitals } = source.sfx;
	return {
		...typeset,
		fontFamily: source.fontFamily,
		sfx: { ...typeset.sfx, fill, tone, dotPitch, tint, outline, edge, roughness, edges, capitals }
	};
}
