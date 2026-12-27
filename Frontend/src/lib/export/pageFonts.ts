import { DEFAULT_TYPESET_STYLE, type MangaBubble, type MangaPage } from '$lib/stores/EditorTypes';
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

/** The fonts of the dialogue on these pages. Sound effects are pictures in a Photoshop file. */
export function dialogueFonts(pages: MangaPage[]): string[] {
	const dialogue = pages
		.flatMap((page) => page.bubbles)
		.filter(
			({ en_text, typeset }) =>
				en_text?.trim() && !typeset?.sfx && typeset?.writingMode !== 'vertical'
		);
	const families = dialogue.map((b) => (b.typeset ?? DEFAULT_TYPESET_STYLE).fontFamily);
	return [...new Set(families)].sort();
}
