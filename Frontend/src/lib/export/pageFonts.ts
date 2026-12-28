import { DEFAULT_TYPESET_STYLE, type MangaBubble, type MangaPage } from '$lib/stores/EditorTypes';
import { fonts } from '$lib/stores/Fonts.svelte';
import { fontOf, sfxFontOf } from './textLayout';

/** The CSS fonts, each once, that have to be loaded before these bubbles can be lettered. */
export function fontsOf(bubbles: MangaBubble[]): Set<string> {
	return new Set(
		bubbles.map(({ typeset }) =>
			typeset?.sfx
				? sfxFontOf(typeset.fontFamily, 16)
				: fontOf(typeset ?? DEFAULT_TYPESET_STYLE, 16)
		)
	);
}

/** The font a sound effect is drawn in: without its own, the same as `sfxFontOf` falls back to. */
export const sfxFamily = (family: string) => (fonts.isAvailable(family) ? family : 'Bangers');

/** The fonts of the text on these pages that can be edited in a Photoshop file. */
export function editableFonts(pages: MangaPage[]): string[] {
	const texts = pages
		.flatMap((page) => page.bubbles)
		.filter(
			({ en_text, typeset }) =>
				en_text?.trim() && (typeset?.sfx || typeset?.writingMode !== 'vertical')
		)
		.map((b) => b.typeset ?? DEFAULT_TYPESET_STYLE);
	const families = texts.map(({ sfx, fontFamily }) => (sfx ? sfxFamily(fontFamily) : fontFamily));
	return [...new Set(families)].sort();
}
