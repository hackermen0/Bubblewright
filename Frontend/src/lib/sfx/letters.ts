/** Single letters of a sound effect that the user moved, turned or resized. */
import type { SfxLetterChange, SfxStyle } from '$lib/stores/EditorTypes';
import type { PlacedLetter } from './layout';

const UNCHANGED = { x: 0, y: 0, turn: 0, scale: 1 };

/**
 * The changes for the word as it is now. Typing moves them along with their letters, and
 * leaves out those of letters that are gone.
 */
export function changesFor(style: Pick<SfxStyle, 'letters'>, word: string[]): SfxLetterChange[] {
	if (!style.letters) return [];
	const { word: old, changes } = style.letters;
	const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
	const most = Math.min(old.length, word.length);
	let before = 0;
	while (before < most && isSame(old[before], word[before])) before++;
	let after = 0;
	while (
		after < most - before &&
		isSame(old[old.length - 1 - after], word[word.length - 1 - after])
	) {
		after++;
	}
	return changes.flatMap((change) => {
		if (change.at < before) return [change];
		if (change.at < old.length - after) return [];
		return [{ ...change, at: change.at + word.length - old.length }];
	});
}

/** What was changed about one letter. */
export function changeOf(style: Pick<SfxStyle, 'letters'>, word: string[], at: number) {
	return { ...UNCHANGED, ...changesFor(style, word).find((c) => c.at === at) };
}

/** Changes one letter, or puts it back if `change` is null. */
export function withLetter(
	style: Pick<SfxStyle, 'letters'>,
	word: string[],
	at: number,
	change: Partial<Omit<SfxLetterChange, 'at'>> | null
): Pick<SfxStyle, 'letters'> {
	const others = changesFor(style, word).filter((c) => c.at !== at);
	const changes = change ? [...others, { ...changeOf(style, word, at), ...change, at }] : others;
	return { letters: changes.length ? { word, changes } : null };
}

/** `scale` is that of the whole word, which takes its letters along. */
export function withChanges(
	placed: PlacedLetter[],
	changes: SfxLetterChange[],
	scale: number
): PlacedLetter[] {
	if (!changes.length) return placed;
	return placed.map((p, i) => {
		const change = changes.find((c) => c.at === i);
		if (!change) return p;
		return {
			...p,
			x: p.x + change.x * scale,
			y: p.y + change.y * scale,
			width: p.width * change.scale,
			height: p.height * change.scale,
			angle: p.angle + (change.turn * Math.PI) / 180
		};
	});
}
