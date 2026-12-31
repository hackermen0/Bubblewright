<script lang="ts">
	import ScanFace from '@lucide/svelte/icons/scan-face';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import { Button } from '$lib';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import { addCharacter, type Story } from '$lib/series/story';
	import type { ChapterMetadata } from '$lib/stores/EditorApi';
	import { seriesState } from '$lib/stores/Series.svelte';
	import CharacterMap, { type Selection } from './CharacterMap.svelte';
	import CharacterSheet from './CharacterSheet.svelte';
	import FindCharactersDialog from './FindCharactersDialog.svelte';
	import RelationshipSheet from './RelationshipSheet.svelte';

	interface Props {
		story: Story;
		chapters: ChapterMetadata[];
		onrenamed: (before: string, after: string) => void;
	}

	let { story, chapters, onrenamed }: Props = $props();

	let selected = $state<Selection>(null);
	let map = $state<CharacterMap | null>(null);
	let added = 0;
	let isFinding = $state(false);

	// Undo can take away what is chosen, so these are looked up each time
	let character = $derived(
		selected?.kind === 'character' && story.characters.find((c) => c.id === selected!.id)
	);
	let relationship = $derived(
		selected?.kind === 'relationship' && story.relationships.find((r) => r.id === selected!.id)
	);

	/** Shows everyone, for when several were added at once. */
	export function showAll() {
		map?.fit();
	}

	function add() {
		const id = seriesState.edit(`add ${++added}`, (s) => addCharacter(s).id);
		if (!id) return;
		selected = { kind: 'character', id };
		map?.show(id);
	}
</script>

{#snippet find(size: 'default' | 'sm')}
	<Button
		variant="outline"
		size={size}
		class="bg-surface shadow-sm"
		title={chapters.length
			? 'Find characters on the pages, and who says each bubble. Free, on this computer.'
			: 'Add a chapter first'}
		icon={ScanFace}
		disabled={chapters.length === 0}
		onclick={() => (isFinding = true)}
	>
		Find on the pages
	</Button>
{/snippet}

<div class="relative min-h-[460px] flex-1">
	<div class="absolute inset-y-0 right-[392px] left-0">
		<CharacterMap bind:this={map} story={story} bind:selected={selected} />
		{#if story.characters.length === 0}
			<div
				class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center"
			>
				<p class="text-ink font-semibold">Who is in this story?</p>
				<p class="text-soft max-w-sm text-sm">
					Add the main characters with a face from the manga, then connect them to show how they are
					related. Or find them on the pages, and let the translator suggest who they are with "Fill
					in from a chapter".
				</p>
				<div class="pointer-events-auto flex gap-3">
					<Button icon={UserPlus} onclick={add}>Add a character</Button>
					{@render find('default')}
				</div>
			</div>
		{:else}
			<div class="absolute top-3 left-3 flex gap-2">
				<Button size="sm" class="shadow-sm" icon={UserPlus} onclick={add}>Add character</Button>
				{@render find('sm')}
			</div>
		{/if}
	</div>

	<aside
		class="border-line bg-surface absolute inset-y-0 right-0 flex w-[376px] flex-col rounded-lg border"
	>
		<ScrollArea class="flex-1" contentClass="p-5">
			{#if character}
				{#key character.id}
					<CharacterSheet
						story={story}
						character={character}
						chapters={chapters}
						bind:selected={selected}
						onrenamed={onrenamed}
					/>
				{/key}
			{:else if relationship}
				{#key relationship.id}
					<RelationshipSheet story={story} relationship={relationship} bind:selected={selected} />
				{/key}
			{:else}
				<p class="text-strong text-sm font-semibold">Choose a character or a line to edit it.</p>
				<ul class="text-soft mt-3 list-disc space-y-2 pl-5 text-sm">
					<li>Drag a face to move it.</li>
					<li>Drag the link button on a face to another character to connect them.</li>
					<li>Drag the background to look around, and scroll to zoom.</li>
				</ul>
			{/if}
		</ScrollArea>
	</aside>
</div>

{#if isFinding}
	<FindCharactersDialog
		story={story}
		chapters={chapters}
		onclose={() => (isFinding = false)}
		onsaved={showAll}
	/>
{/if}
