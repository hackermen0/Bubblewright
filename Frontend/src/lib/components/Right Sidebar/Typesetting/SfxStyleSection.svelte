<script lang="ts">
	import Loader from '$lib/components/ui/Loader.svelte';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import MoveLetter from '@lucide/svelte/icons/a-large-small';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { Button, editorState, historyManager } from '$lib';
	import { FOR_SFX } from '$lib/fonts/catalogue';
	import {
		currentFill,
		withCapitals,
		withEdges,
		withFill,
		type SfxEdges,
		type SfxFill
	} from '$lib/sfx/style';
	import { CURVES, GROWTHS, LETTER_SCALES, SCALES, STRETCHES } from '$lib/sfx/handles';
	import { changeOf, changesFor, withLetter } from '$lib/sfx/letters';
	import { placeSfx } from '$lib/sfx/renderSfx';
	import { fonts } from '$lib/stores/Fonts.svelte';
	import SfxSwitch from '../SfxSwitch.svelte';
	import type { SfxStyle } from '$lib/stores/EditorTypes';
	import type { PageSnapshot } from '$lib/stores/History.svelte';

	const FILLS: { value: SfxFill; label: string }[] = [
		{ value: 'black', label: 'Black' },
		{ value: 'dots', label: 'Dots' },
		{ value: 'grey', label: 'Grey' },
		{ value: 'white', label: 'White' },
		{ value: 'clear', label: 'Clear' }
	];
	const EDGES: { value: SfxEdges; label: string }[] = [
		{ value: 'wavy', label: 'Wavy' },
		{ value: 'torn', label: 'Torn' },
		{ value: 'brush', label: 'Brush' }
	];
	const CAPITALS: { value: NonNullable<SfxStyle['capitals']>; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'first', label: 'First letters' }
	];
	const ARRANGEMENTS: { value: NonNullable<SfxStyle['arrange']>; label: string }[] = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'stacked', label: 'Stacked' },
		{ value: 'across', label: 'Across' },
		{ value: 'rotated', label: 'Turned' }
	];

	let page = $derived(editorState.activePage);
	let bubble = $derived(page?.bubbles.find((b) => b.id === editorState.activeBubbleId));
	let sfx = $derived(bubble?.typeset?.sfx);
	let sample = $derived(
		withCapitals(bubble?.en_text?.trim().split(/\s+/)[0] || 'Crash', sfx?.capitals)
	);
	let marked = $derived(page?.bubbles.filter((b) => b.is_sfx) ?? []);

	let word = $derived((bubble && placeSfx(bubble)?.word) ?? []);
	let changedLetters = $derived(sfx ? changesFor(sfx, word).length : 0);
	/** The letter that was clicked on the page. */
	let letter = $derived.by(() => {
		const active = editorState.activeLetter;
		if (!sfx || !bubble || active?.bubbleId !== bubble.id || !word[active.at]) return null;
		const { at } = active;
		const isChanged = changesFor(sfx, word).some((c) => c.at === at);
		return { at, char: word[at], isChanged, ...changeOf(sfx, word, at) };
	});
	/** What the handles and sliders change about the whole word. */
	const FIRST_SHAPE = { scale: 1, spacing: 0, turn: 0, curve: 0, stretch: 1, grow: 0 };
	let isShaped = $derived.by(() => {
		if (!sfx || !bubble?.typeset) return false;
		const { offsetX, offsetY } = bubble.typeset;
		const keys = Object.keys(FIRST_SHAPE) as (keyof typeof FIRST_SHAPE)[];
		const isChanged = keys.some((key) => (sfx[key] ?? FIRST_SHAPE[key]) !== FIRST_SHAPE[key]);
		return isChanged || !!offsetX || !!offsetY;
	});

	// Taken at the first movement of a slider, so that a whole drag is one undo step.
	let before: PageSnapshot | null = null;

	function change(changes: Partial<SfxStyle>) {
		if (!page || !sfx) return;
		before ??= historyManager.captureSnapshot(page.pageId);
		Object.assign(sfx, changes);
	}

	function finish() {
		if (page && before) historyManager.recordSnapshotChange(page.pageId, before);
		before = null;
		editorState.saveTypesetting();
	}

	function choose(changes: Partial<SfxStyle>) {
		change(changes);
		finish();
	}

	function resetShape() {
		change(FIRST_SHAPE);
		Object.assign(bubble!.typeset!, { offsetX: 0, offsetY: 0 });
		finish();
	}

	function useFont(family: string) {
		if (!page || !bubble?.typeset) return;
		historyManager.recordState(page.pageId);
		bubble.typeset.fontFamily = family;
		editorState.saveTypesetting();
	}

	function growthName(grow: number): string {
		const percent = Math.round(100 * Math.abs(grow));
		return percent ? `${percent}% to the ${grow > 0 ? 'end' : 'start'}` : 'Even';
	}

	function tintName(tint: number): string {
		const percent = Math.round(100 * Math.abs(tint));
		return percent ? `${percent}% ${tint > 0 ? 'darker' : 'lighter'}` : 'None';
	}

	function usePlainText() {
		if (!page || !bubble?.typeset) return;
		historyManager.recordState(page.pageId);
		bubble.typeset.sfx = null;
		editorState.saveTypesetting();
	}
</script>

{#snippet slider(
	label: string,
	value: number,
	[min, max, step]: [number, number, number],
	shown: string,
	apply: (value: number) => Partial<SfxStyle>
)}
	<label class="flex flex-col gap-1.5">
		<span class="text-muted flex items-center justify-between text-xs font-semibold">
			{label}
			<span class="text-accent-ink font-bold">{shown}</span>
		</span>
		<input
			type="range"
			min={min}
			max={max}
			step={step}
			value={value}
			oninput={(e) => change(apply(Number(e.currentTarget.value)))}
			onchange={finish}
			class="accent-accent w-full"
		/>
	</label>
{/snippet}

{#snippet choices(
	label: string,
	options: { value: string; label: string }[],
	current: string,
	pick: (value: any) => void
)}
	<div class="flex flex-col gap-1.5" role="group" aria-label={label}>
		<span class="text-muted text-xs font-semibold">{label}</span>
		<div class="border-primary-border bg-sunken flex flex-row rounded-lg border-2 p-0.5">
			{#each options as option (option.value)}
				<button
					onclick={() => pick(option.value)}
					aria-pressed={current === option.value}
					class="flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors {current ===
					option.value
						? 'bg-accent text-on-accent shadow-sm'
						: 'text-muted hover:bg-well'}"
				>
					{option.label}
				</button>
			{/each}
		</div>
	</div>
{/snippet}

{#if bubble}
	<div class="flex flex-col gap-3 px-1">
		<div class="flex items-center justify-between">
			<p class="text-ink text-sm font-semibold">Sound effect</p>
			<SfxSwitch />
		</div>

		{#if bubble.is_sfx}
			<Button
				class="flex w-full items-center justify-center gap-2"
				onclick={() => editorState.matchSfx([bubble.id], true)}
				disabled={editorState.isMatchingSfx}
			>
				{#if editorState.isMatchingSfx}
					<Loader />
					Matching...
				{:else}
					<Sparkles class="h-4 w-4" />
					{sfx ? 'Match original again' : 'Match original'}
				{/if}
			</Button>
		{/if}
		{#if marked.length > 0}
			<Button
				variant="outline"
				class="border-primary-border w-full border-2"
				onclick={() => editorState.matchSfx(marked.map((b) => b.id))}
				disabled={editorState.isMatchingSfx}
			>
				Match all on page ({marked.length})
			</Button>
		{/if}

		{#if sfx}
			{#if !bubble.en_text?.trim()}
				<p class="text-warn text-xs">Type the English sound above to see it on the page.</p>
			{:else}
				<p class="text-muted text-xs">
					Press Enter in the text above to start a new line. Drag the handles on the page to shape
					the word.
				</p>
			{/if}
			{@render choices('Fill', FILLS, currentFill(sfx), (fill) => choose(withFill(sfx, fill)))}
			{#if sfx.fill === 'tone'}
				{@const darkness = Math.round(100 * (1 - sfx.tone / 255))}
				{@render slider('Darkness', darkness, [5, 90, 1], `${darkness}%`, (v) => ({
					tone: Math.round(255 * (1 - v / 100))
				}))}
				{#if sfx.dotPitch > 0}
					{@render slider('Dot spacing', sfx.dotPitch, [2, 16, 0.1], `${sfx.dotPitch}px`, (v) => ({
						dotPitch: v
					}))}
				{/if}
			{/if}
			{#if sfx.fill === 'clear'}
				{@const tint = sfx.tint ?? 0}
				{@render slider('Tint', tint, [-0.9, 0.9, 0.05], tintName(tint), (v) => ({ tint: v }))}
				{#if tint > 0}
					{@render slider(
						'Dot spacing',
						sfx.dotPitch,
						[0, 16, 0.5],
						sfx.dotPitch ? `${sfx.dotPitch}px` : 'No dots',
						(v) => ({ dotPitch: v && Math.max(v, 2) })
					)}
				{/if}
			{/if}
			{#if sfx.fill !== 'solid'}
				{@render slider('Outline', sfx.outline, [0, 12, 0.1], `${sfx.outline}px`, (v) => ({
					outline: v
				}))}
			{/if}
			{@render slider('White edge', sfx.edge, [0, 12, 0.1], `${sfx.edge}px`, (v) => ({ edge: v }))}
			{@render choices('Rough edges', EDGES, sfx.edges ?? 'wavy', (edges) =>
				choose(withEdges(sfx, edges))
			)}
			{@render slider(
				'Roughness',
				sfx.roughness,
				[0, 1, 0.01],
				`${Math.round(100 * sfx.roughness)}%`,
				(v) => ({ roughness: v })
			)}
			<div class="flex flex-col gap-1.5" role="group" aria-label="Lettering">
				<span class="text-muted text-xs font-semibold">Lettering</span>
				<ScrollArea class="-mr-3 max-h-52" contentClass="grid grid-cols-2 gap-1.5 pr-3">
					{#each FOR_SFX.filter((f) => fonts.has(f)) as family (family)}
						{@const isUsed = bubble.typeset?.fontFamily === family}
						<button
							onclick={() => useFont(family)}
							aria-pressed={isUsed}
							title={family}
							aria-label={family}
							style="font-family: '{family}'"
							class="h-10 truncate rounded-md border-2 px-2 text-xl leading-none transition-colors {isUsed
								? 'border-accent bg-accent text-on-accent'
								: 'border-primary-border bg-surface text-ink hover:bg-well'}"
						>
							{sample}
						</button>
					{/each}
				</ScrollArea>
			</div>
			{@render choices('Capitals', CAPITALS, sfx.capitals ?? 'all', (capitals) =>
				choose({ capitals })
			)}
			{@render choices('Direction', ARRANGEMENTS, sfx.arrange ?? 'auto', (arrange) =>
				choose({ arrange })
			)}
			{@render slider(
				'Size',
				sfx.scale ?? 1,
				[...SCALES, 0.05],
				`${Math.round(100 * (sfx.scale ?? 1))}%`,
				(v) => ({ scale: v })
			)}
			{@render slider(
				'Letter spacing',
				sfx.spacing ?? 0,
				[-0.2, 1.5, 0.05],
				`${Math.round(100 * (sfx.spacing ?? 0))}%`,
				(v) => ({ spacing: v })
			)}
			{@render slider(
				'Length',
				sfx.stretch ?? 1,
				[...STRETCHES, 0.05],
				`${Math.round(100 * (sfx.stretch ?? 1))}%`,
				(v) => ({ stretch: v })
			)}
			{@render slider('Growing', sfx.grow ?? 0, [...GROWTHS, 0.05], growthName(sfx.grow ?? 0), (v) => ({
				grow: v
			}))}
			{@render slider('Tilt', sfx.turn ?? 0, [-180, 180, 1], `${Math.round(sfx.turn ?? 0)}°`, (v) => ({
				turn: v
			}))}
			{@render slider(
				'Curve',
				sfx.curve ?? 0,
				[...CURVES, 0.05],
				`${Math.round(100 * (sfx.curve ?? 0))}%`,
				(v) => ({ curve: v })
			)}
			{#if isShaped}
				<Button variant="outline" class="border-primary-border w-full border-2" onclick={resetShape}>
					<RotateCcw />
					Reset size, shape and place
				</Button>
			{/if}
			<div class="border-line-soft flex flex-col gap-3 border-t pt-3" role="group" aria-label="Single letters">
				<p class="text-ink text-sm font-semibold">
					{letter ? `Letter ${letter.char}` : 'Single letters'}
				</p>
				{#if letter}
					{@const { at } = letter}
					{@render slider(
						'Letter size',
						letter.scale,
						[...LETTER_SCALES, 0.05],
						`${Math.round(100 * letter.scale)}%`,
						(v) => withLetter(sfx, word, at, { scale: v })
					)}
					{@render slider(
						'Letter tilt',
						letter.turn,
						[-180, 180, 1],
						`${Math.round(letter.turn)}°`,
						(v) => withLetter(sfx, word, at, { turn: v })
					)}
					<Button
						variant="outline"
						class="border-primary-border w-full border-2"
						onclick={() => choose(withLetter(sfx, word, at, null))}
						disabled={!letter.isChanged}
					>
						<RotateCcw />
						Reset this letter
					</Button>
				{:else if editorState.activeTypesettingTool === 'letters'}
					<p class="text-muted text-xs">
						Drag a letter on the page to move it. Click it to turn or resize it.
					</p>
				{:else}
					<Button
						variant="outline"
						class="border-primary-border w-full border-2"
						onclick={() => editorState.setTypesettingTool('letters')}
					>
						<MoveLetter />
						Move single letters
					</Button>
				{/if}
				{#if changedLetters > 0}
					<Button
						variant="outline"
						class="border-primary-border w-full border-2"
						onclick={() => choose({ letters: null })}
					>
						<RotateCcw />
						Reset all letters ({changedLetters})
					</Button>
				{/if}
			</div>
			<Button
				variant="outline"
				class="border-primary-border w-full border-2"
				onclick={usePlainText}
			>
				Use plain text instead
			</Button>
		{/if}
	</div>
{/if}
