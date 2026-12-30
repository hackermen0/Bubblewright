<!-- The letters of a sound effect, to move, turn and resize one by one. -->
<script lang="ts">
	import { editorState } from '$lib';
	import { frameOf, moveLetter, resizeLetter, turnLetter } from '$lib/sfx/handles';
	import { changeOf, withLetter } from '$lib/sfx/letters';
	import type { PlacedSfx } from '$lib/sfx/renderSfx';
	import type { MangaBubble, Point, SfxLetterChange, SfxStyle } from '$lib/stores/EditorTypes';
	import { dragTypeset, type TypesetDrag } from './dragTypeset.svelte';
	import Handle from './Handle.svelte';

	interface Props extends Pick<TypesetDrag, 'placeOf' | 'onshaping'> {
		bubble: MangaBubble;
		sfx: PlacedSfx;
		/** Page pixels in one pixel of the screen. */
		pixel: number;
	}

	let { bubble, sfx, pixel, placeOf, onshaping }: Props = $props();

	const ROOM = 6; // screen pixels
	const STEM = 26;

	let offset = $derived({ x: bubble.typeset?.offsetX ?? 0, y: bubble.typeset?.offsetY ?? 0 });
	let active = $derived.by(() => {
		const letter = editorState.activeLetter;
		if (letter?.bubbleId !== bubble.id || editorState.activeBubbleId !== bubble.id) return null;
		const placed = sfx.letters[letter.at];
		if (!placed) return null;
		const corners = frameOf([placed], placed.angle, ROOM * pixel);
		const top = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
		const knob = {
			x: top.x + STEM * pixel * Math.sin(placed.angle),
			y: top.y - STEM * pixel * Math.cos(placed.angle)
		};
		return { at: letter.at, placed, corners, top, knob };
	});

	const outline = (corners: Point[]) => corners.map((p) => `${p.x},${p.y}`).join(' ');

	type Letter = Omit<SfxLetterChange, 'at'>;

	/** `from` and `to` are where the pointer was and is, relative to the letter's middle. */
	function drag(
		e: PointerEvent,
		at: number,
		pull: (letter: Letter, from: Point, to: Point, style: SfxStyle) => Partial<Letter>
	) {
		const { word, letters } = sfx;
		const start = placeOf(e);
		const from = { x: start.x - offset.x - letters[at].x, y: start.y - offset.y - letters[at].y };
		dragTypeset(e, {
			bubble,
			placeOf,
			onshaping,
			change: ({ sfx: style }, by) => {
				const to = { x: from.x + by.x, y: from.y + by.y };
				const change = pull(changeOf(style!, word, at), from, to, style!);
				return { sfx: { ...style!, ...withLetter(style!, word, at, change) } };
			}
		});
	}

	function pick(e: PointerEvent, at: number) {
		if (e.button !== 0) return;
		editorState.activeBubbleId = bubble.id;
		editorState.activeLetter = { bubbleId: bubble.id, at };
		drag(e, at, (letter, from, to, style) =>
			moveLetter(letter, style, { x: to.x - from.x, y: to.y - from.y })
		);
	}
</script>

<g transform="translate({offset.x} {offset.y})" data-sfx-letters={bubble.id}>
	{#each sfx.letters as letter, at}
		{#if letter.char !== ' '}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<polygon
				points={outline(frameOf([letter], letter.angle))}
				stroke-width={pixel}
				stroke-dasharray="{3 * pixel}"
				class="pointer-events-auto cursor-move touch-none fill-transparent stroke-indigo-500/60 hover:fill-indigo-500/20"
				data-letter={at}
				onpointerdown={(e) => pick(e, at)}
			></polygon>
		{/if}
	{/each}
	{#if active}
		{@const { at, placed, corners, top, knob } = active}
		<polygon
			points={outline(corners)}
			fill="none"
			stroke-width={1.5 * pixel}
			class="stroke-indigo-500"
		></polygon>
		<line
			x1={top.x}
			y1={top.y}
			x2={knob.x}
			y2={knob.y}
			stroke-width={pixel}
			class="stroke-indigo-500"
		></line>
		{#each corners as corner, i}
			<Handle
				at={corner}
				pixel={pixel}
				shape="square"
				angle={placed.angle}
				way={placed.angle + (i % 2 ? -1 : 1) * (Math.PI / 4)}
				title="Drag to resize this letter"
				onpointerdown={(e) => drag(e, at, resizeLetter)}
			/>
		{/each}
		<Handle
			at={knob}
			pixel={pixel}
			shape="circle"
			title="Drag to turn this letter"
			onpointerdown={(e) => drag(e, at, turnLetter)}
		/>
	{/if}
</g>
