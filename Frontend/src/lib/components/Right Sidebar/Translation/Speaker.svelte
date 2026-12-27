<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import ScanFace from '@lucide/svelte/icons/scan-face';
	import { Button, editorState } from '$lib';
	import { choices } from '$lib/series/people';
	import {
		apiCharacterFinder,
		apiLookAtPage,
		apiSpeakers,
		type FoundSpeakers
	} from '$lib/stores/EditorApi';
	import type { MangaBubble } from '$lib/stores/EditorTypes';
	import { seriesState } from '$lib/stores/Series.svelte';

	let { bubble }: { bubble: MangaBubble } = $props();

	let found = $state.raw<(FoundSpeakers & { page: string }) | null>(null);
	let canFind = $state(false);
	let isFinding = $state(false);
	let error = $state('');

	let story = $derived(seriesState.id === editorState.series?.id ? seriesState.story : null);
	let people = $derived(story ? choices(story) : []);
	let page = $derived(`${editorState.workspaceId} ${editorState.activePageId}`);
	let here = $derived(found?.page === page ? found : null);
	let suggested = $derived(here?.speakers[bubble.id] ?? '');
	/** One that was deleted from the series since is no speaker any more. */
	let speaker = $derived(
		story?.characters.find(
			(c) => bubble.speaker && (c.id === bubble.speaker || c.also.includes(bubble.speaker))
		)?.id ?? (bubble.speaker === '' ? '' : suggested)
	);
	/** The speakers belong to these bubbles, so they are looked up again when one is added. */
	let bubbleIds = $derived(editorState.activePage?.bubbles.map((b) => b.id).join());

	onMount(async () => {
		try {
			const id = editorState.series?.id;
			if (id && seriesState.id !== id) await seriesState.open(id);
			canFind = (await apiCharacterFinder()).state === 'ready';
		} catch (err) {
			console.error('Failed to load the characters:', err);
		}
	});

	$effect(() => {
		void bubbleIds;
		const asked = page;
		untrack(() => load(asked));
	});

	async function load(asked: string) {
		error = '';
		const { workspaceId, activePageId } = editorState;
		if (!workspaceId || !activePageId) return;
		try {
			const answer = await apiSpeakers(workspaceId, activePageId);
			if (asked === page) found = { ...answer, page: asked };
		} catch (err) {
			console.error('Failed to load the speakers:', err);
		}
	}

	async function find() {
		const asked = page;
		isFinding = true;
		error = '';
		try {
			const answer = await apiLookAtPage(editorState.workspaceId!, editorState.activePageId!);
			if (asked === page) found = { ...answer, page: asked };
		} catch (err) {
			console.error('Failed to find the speakers:', err);
			error = 'That did not work. Check that the server is running, then try again.';
		}
		isFinding = false;
	}

	function choose(id: string) {
		// What was found needs no choice of its own, and can still get better
		editorState.setSpeaker(bubble.id, id === suggested ? null : id);
	}
</script>

{#if people.length}
	<div class="flex flex-col gap-2 px-1">
		<div class="flex items-center justify-between">
			<label for="speaker" class="text-ink text-sm font-semibold">Speaker</label>
			{#if canFind && here && !here.looked}
				<Button
					variant="ghost"
					size="sm"
					class="h-6 px-2 text-xs"
					title="Finds who says the bubbles with a tail on this page. Free, on this computer."
					onclick={find}
					disabled={isFinding}
				>
					{#if isFinding}<Loader2 class="animate-spin" />{:else}<ScanFace />{/if}Find speakers
				</Button>
			{/if}
		</div>
		<select
			id="speaker"
			class="border-primary-border focus:outline-accent focus:ring-accent bg-surface text-ink w-full rounded-lg border px-3 py-2 text-sm focus:ring-1"
			value={speaker}
			onchange={(e) => choose(e.currentTarget.value)}
		>
			<option value="">Not known</option>
			{#each people as { id, name } (id)}
				<option value={id}>{name}</option>
			{/each}
		</select>
		{#if error}
			<p role="alert" class="text-danger text-xs">{error}</p>
		{:else if speaker && speaker === suggested}
			<p class="text-muted text-xs">Found from the tail of the bubble. Change it if it is wrong.</p>
		{:else if here?.looked && Object.keys(here.speakers).length === 0}
			<p class="text-muted text-xs">
				No speakers were found here. Say who is who first, in Characters and Terms.
			</p>
		{/if}
	</div>
{/if}
