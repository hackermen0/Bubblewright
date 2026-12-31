<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { Button, editorState } from '$lib';
	import { count } from '$lib/components/Library/editedAgo';
	import { field } from '$lib/components/Library/field';
	import Modal from '$lib/components/Library/Modal.svelte';
	import ProgressBar from '$lib/components/ui/ProgressBar.svelte';
	import TranslatorSwitch from '$lib/components/ui/TranslatorSwitch.svelte';
	import TranslatorWait from '$lib/components/ui/TranslatorWait.svelte';
	import {
		apiDetect,
		apiEndFillIn,
		apiFillIn,
		apiPreviewFillIn,
		apiRunOcr,
		ModelsNotReady,
		type ChapterMetadata,
		type FillInPreview
	} from '$lib/stores/EditorApi';
	import { seriesState } from '$lib/stores/Series.svelte';
	import { forHowMuch } from '$lib/stores/TranslationSettings';
	import { translators } from '$lib/stores/Translators.svelte';

	interface Props {
		chapters: ChapterMetadata[];
		onclose: () => void;
		/** There are suggestions to look at. The window may have been closed by then. */
		onfilled: (isClosed: boolean) => Promise<void>;
		/** It failed after the window was closed. */
		onfailed: (message: string) => void;
	}

	let { chapters, onclose, onfilled, onfailed }: Props = $props();

	// svelte-ignore state_referenced_locally
	let chapterId = $state(
		(
			chapters.find((c) => c.workspace_id === editorState.workspaceId) ??
			chapters.find((c) => !c.summary) ??
			chapters[0]
		).workspace_id
	);
	let preview = $state<FillInPreview | null>(null);
	let error = $state('');
	/** The page that is being read, and out of how many. */
	let reading = $state<{ done: number; of: number } | null>(null);
	let wantsToStop = false;
	let wait = $state<{ since: number; halfPrice: boolean } | null>(null);
	let isClosed = false;

	onDestroy(() => {
		wantsToStop = true;
		isClosed = true;
	});

	async function look() {
		preview = null;
		error = '';
		const chapter = chapterId;
		try {
			await seriesState.flush();
			const answer = await apiPreviewFillIn(chapter);
			if (chapter === chapterId) preview = answer;
		} catch (err) {
			console.error('Failed to look at the chapter:', err);
			error = 'This chapter could not be loaded. Check that the server is running.';
		}
	}

	// What is sent, and what it costs, depends on the translator
	$effect(() => {
		void translators.settings;
		untrack(look);
	});

	/** Finds and reads the text on pages where nobody has done that yet. Free, on this computer. */
	async function readPages() {
		if (!preview) return;
		const [chapter, pages] = [chapterId, preview.unread];
		error = '';
		wantsToStop = false;
		reading = { done: 0, of: pages.length };
		try {
			for (const { page_id, detected } of pages) {
				if (wantsToStop) break;
				const found = detected || (await apiDetect(chapter, page_id, 'bubbles')).bubbles.length > 0;
				// These pages have no Japanese at all, so there is nothing to lose
				if (found) await apiRunOcr(chapter, page_id, { again: true });
				reading.done++;
			}
		} catch (err) {
			console.error('Failed to read the pages:', err);
			error =
				err instanceof ModelsNotReady
					? err.message
					: 'Reading stopped. The pages before this one are kept. Check the server, then go on.';
		}
		reading = null;
		// The editor would otherwise still show these pages without text
		await editorState.reloadIfOpen([chapter]).catch(console.error);
		const problem = error;
		if (!isClosed) await look();
		error ||= problem;
	}

	async function fillIn() {
		if (!(await translators.canTranslate())) return;
		error = '';
		wait = { since: Date.now(), halfPrice: preview?.half_price ?? false };
		try {
			const isDone = await apiFillIn(chapterId, ({ seconds, half_price }) => {
				wait = { since: Date.now() - seconds * 1000, halfPrice: half_price };
			});
			if (isDone) await onfilled(isClosed);
		} catch (err) {
			console.error('Failed to fill in from the chapter:', err);
			error = err instanceof Error ? err.message : 'That did not work. Try again.';
			if (isClosed) onfailed(`Filling in stopped: ${error}`);
		} finally {
			wait = null;
		}
	}

	async function end(how: 'stop' | 'full-price') {
		try {
			await apiEndFillIn(chapterId, how);
			if (how === 'full-price' && wait) wait.halfPrice = false;
		} catch (err) {
			console.error('Could not end the wait:', err);
			error = 'That did not reach the server. Is it still running?';
		}
	}

	let isBusy = $derived(Boolean(reading || wait));
</script>

<Modal
	title="Fill in from a chapter"
	action="Fill in"
	cancel={isBusy ? 'Close' : 'Cancel'}
	isReady={Boolean(preview?.lines) && !isBusy}
	onaction={async () => void fillIn()}
	onclose={onclose}
>
	<p class="text-soft text-sm">
		{translators.current?.name ?? 'The translator'} reads the text of one chapter and suggests its characters,
		how they are related, terms, jokes and a summary. You choose what to keep. Faces are not included.
	</p>
	<select
		class="{field} mt-4 text-sm"
		aria-label="Chapter"
		bind:value={chapterId}
		onchange={look}
		disabled={isBusy}
	>
		{#each chapters as chapter (chapter.workspace_id)}
			<option value={chapter.workspace_id}>{chapter.name}</option>
		{/each}
	</select>

	<div class="mt-4 flex min-h-16 flex-col gap-3 text-sm">
		<TranslatorSwitch disabled={isBusy} />
		{#if translators.current?.isLocal}
			<p class="text-muted text-xs">
				Models on your own computer often read names wrong and can mix people up. Check what they
				suggest.
			</p>
		{/if}
		{#if wait}
			<TranslatorWait
				since={wait.since}
				halfPrice={wait.halfPrice}
				translator={translators.current}
				onend={end}
			/>
			<p class="text-muted text-xs">
				You can close this window. The suggestions wait for you in the series.
			</p>
		{:else if reading}
			<div>
				<div class="flex items-center justify-between gap-3">
					<p role="status" class="text-ink">
						Reading page {Math.min(reading.done + 1, reading.of)} of {reading.of}...
					</p>
					<Button size="sm" variant="outline" type="button" onclick={() => (wantsToStop = true)}>
						Stop
					</Button>
				</div>
				<ProgressBar class="mt-2" label="Reading" value={reading.done} max={reading.of} />
			</div>
		{:else if preview}
			{#if preview.unread.length}
				<div class="border-line-soft bg-sunken rounded-lg border p-3">
					<p class="text-ink">
						{preview.unread.length === preview.pages
							? 'The text of this chapter has not been read yet.'
							: `${count(preview.unread.length, 'page')} of ${preview.pages} ${preview.unread.length === 1 ? 'has' : 'have'} not been read yet.`}
						Reading {preview.unread.length === 1 ? 'it' : 'them'} is free and happens on this computer.
					</p>
					<Button size="sm" class="mt-3" type="button" onclick={readPages}>
						Read {count(preview.unread.length, 'page')}
					</Button>
				</div>
			{/if}
			{#if preview.lines}
				<p class="text-strong">
					Sends {count(preview.lines, 'line')} of Japanese to {preview.model}{forHowMuch(
						preview.dollars,
						preview.half_price,
						1
					)}.
				</p>
			{/if}
		{/if}
		{#if error}<p role="alert" class="text-danger">{error}</p>{/if}
	</div>
</Modal>
