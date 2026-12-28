<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button, editorState } from '$lib';
	import { count } from '$lib/components/Library/editedAgo';
	import { field } from '$lib/components/Library/field';
	import Modal from '$lib/components/Library/Modal.svelte';
	import Loader from '$lib/components/ui/Loader.svelte';
	import ProgressBar from '$lib/components/ui/ProgressBar.svelte';
	import { choices, NEW, newOnes, NOBODY, saveAnswers, type Answer } from '$lib/series/people';
	import type { Story } from '$lib/series/story';
	import {
		apiCharacterFinder,
		apiDownloadCharacterFinder,
		apiLookAtPage,
		apiPagesToLookAt,
		apiRecognise,
		personUrl,
		type ChapterMetadata,
		type CharacterFinderStatus,
		type UnknownPerson
	} from '$lib/stores/EditorApi';
	import { megabytes } from '$lib/stores/ModelSetup.svelte';
	import { seriesState } from '$lib/stores/Series.svelte';

	interface Props {
		story: Story;
		chapters: ChapterMetadata[];
		onclose: () => void;
		/** The user said who some of them are. */
		onsaved: () => void;
	}

	let { story, chapters, onclose, onsaved }: Props = $props();

	const LICENCE = 'https://huggingface.co/ragavsachdeva/magiv2';
	const ALL = 'all';
	const CHECK_MS = 1000;
	const SHOWN = 8;

	let finder = $state<CharacterFinderStatus | null>(null);
	let pages = $state<{ workspace_id: string; pages: number; new: string[] }[] | null>(null);
	let chosen = $state(ALL);
	let looking = $state<{ done: number; of: number } | null>(null);
	let isRecognising = $state(false);
	let groups = $state.raw<UnknownPerson[] | null>(null);
	let answers = $state<Answer[]>([]);
	let error = $state('');
	let isClosed = false;
	let wantsToStop = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => {
		isClosed = true;
		clearTimeout(timer);
	});

	const isNew = (id: string) => pages?.some((c) => c.workspace_id === id && c.new.length);
	let todo = $derived(
		(pages ?? [])
			.filter((c) => chosen === ALL || c.workspace_id === chosen)
			.flatMap((c) => c.new.map((page) => ({ chapter: c.workspace_id, page })))
	);
	let isBusy = $derived(Boolean(looking) || isRecognising);
	let isDecided = $derived(answers.some((a) => a.who));

	let action = $derived.by(() => {
		if (groups) return groups.length ? 'Save' : 'OK';
		if (finder?.state === 'ready' || !finder) {
			return todo.length ? `Look through ${count(todo.length, 'page')}` : 'Show who was found';
		}
		if (finder.state === 'downloading') return 'Downloading';
		return finder.done ? 'Go on downloading' : `Agree and download ${megabytes(finder.total)} MB`;
	});
	let isReady = $derived(
		groups
			? groups.length === 0 || isDecided
			: !isBusy && (finder?.state === 'ready' ? Boolean(pages) : canDownload(finder))
	);

	function canDownload(status: CharacterFinderStatus | null) {
		return status?.state === 'missing' || status?.state === 'failed';
	}

	async function check() {
		try {
			finder = await apiCharacterFinder();
			error = '';
			if (finder.state === 'ready' && !pages) await loadPages();
		} catch (err) {
			console.error('Failed to look for the character finder:', err);
			error = 'The server did not answer. Check that it is running.';
		}
		if (!isClosed && finder?.state === 'downloading') timer = setTimeout(check, CHECK_MS);
	}

	async function loadPages() {
		pages = await apiPagesToLookAt(seriesState.id!);
		const open = editorState.workspaceId;
		if (open && isNew(open)) chosen = open;
	}

	check();

	async function act() {
		if (groups) {
			if (groups.length) {
				await saveAnswers(groups, answers);
				onsaved();
			}
			onclose();
		} else if (finder?.state === 'ready') {
			void look();
		} else {
			finder = await apiDownloadCharacterFinder();
			await check();
		}
	}

	async function look() {
		error = '';
		wantsToStop = false;
		const wanted = todo;
		try {
			if (wanted.length) looking = { done: 0, of: wanted.length };
			for (const { chapter, page } of wanted) {
				if (wantsToStop || isClosed) break;
				await apiLookAtPage(chapter, page, false);
				looking!.done++;
			}
			looking = null;
			isRecognising = true;
			await seriesState.flush();
			// Also after stopping or closing, so that nothing that was found is lost
			const unknown = await apiRecognise(seriesState.id!);
			answers = unknown.map(() => ({ who: '', name: '' }));
			groups = unknown;
		} catch (err) {
			console.error('Failed to find characters:', err);
			error = 'It stopped. The pages before this one are kept. Check the server, then go on.';
			pages = await apiPagesToLookAt(seriesState.id!).catch(() => pages);
		}
		looking = null;
		isRecognising = false;
	}
</script>

<Modal
	title={groups?.length ? 'Who are they?' : 'Find characters on the pages'}
	action={action}
	cancel={groups ? 'Later' : isBusy || finder?.state === 'downloading' ? 'Close' : 'Cancel'}
	isWide={Boolean(groups?.length)}
	isReady={isReady}
	onaction={act}
	onclose={onclose}
>
	{#if groups?.length}
		<p class="text-soft text-sm">
			These people come back and are not in your list yet. Say who they are, or leave some for
			later. Bystanders, hands and feet get mixed up, so choose "Nobody important" for those.
		</p>
		<ul class="divide-line-soft mt-3 max-h-[58vh] divide-y overflow-y-auto text-sm">
			{#each groups as group, i (i)}
				<li class="py-3">
					<div class="flex h-20 gap-1.5 overflow-hidden">
						{#each group.people.slice(0, SHOWN) as person (personUrl(person))}
							<img
								src={personUrl(person)}
								alt=""
								class="border-line-soft h-20 w-20 shrink-0 rounded-md border object-cover object-top"
							/>
						{/each}
					</div>
					<div class="mt-2 flex items-center gap-3">
						<span class="text-soft w-44 shrink-0">
							{count(group.people.length, 'picture')} on {count(group.pages, 'page')}
						</span>
						<select
							class="{field} !w-56 py-1.5"
							aria-label="Who is this?"
							bind:value={answers[i].who}
						>
							<option value="">Decide later</option>
							<option value={NEW}>New character</option>
							{#each choices(story) as { id, name } (id)}
								<option value={id}>{name}</option>
							{/each}
							{#each newOnes(answers, i) as { who, name } (who)}
								<option value={who}>{name} (new)</option>
							{/each}
							<option value={NOBODY}>Nobody important</option>
						</select>
						{#if answers[i].who === NEW}
							<input
								class="{field} min-w-0 flex-1 py-1.5"
								aria-label="Name in English"
								placeholder="Name, or leave it for later"
								maxlength="300"
								bind:value={answers[i].name}
							/>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else if groups}
		<p class="text-ink text-sm">
			Nobody new was found. The characters you have were looked for on every page, and are in their
			sheets under "On the pages".
		</p>
	{:else if looking}
		<div class="flex items-center justify-between gap-3 text-sm">
			<p role="status" class="text-ink">
				Looking at page {Math.min(looking.done + 1, looking.of)} of {looking.of}...
			</p>
			<Button size="sm" variant="outline" type="button" onclick={() => (wantsToStop = true)}>
				Stop
			</Button>
		</div>
		<ProgressBar class="mt-2" label="Pages" value={looking.done} max={looking.of} />
	{:else if isRecognising}
		<p role="status" class="text-ink flex items-center gap-2 text-sm">
			<Loader />Comparing everyone who was found...
		</p>
	{:else if finder?.state === 'ready'}
		<p class="text-soft text-sm">
			Finds everyone on the pages and who says each bubble that has a tail. It is free and happens
			on this computer, in a second or two for each page.
		</p>
		{#if pages}
			<select class="{field} mt-4 text-sm" aria-label="Chapter" bind:value={chosen}>
				<option value={ALL}>All chapters</option>
				{#each chapters as chapter (chapter.workspace_id)}
					<option value={chapter.workspace_id}>
						{chapter.name}{isNew(chapter.workspace_id) ? '' : ' (done)'}
					</option>
				{/each}
			</select>
		{/if}
	{:else if finder?.state === 'downloading'}
		<p role="status" class="text-ink text-sm">
			{finder.done < finder.total
				? `${megabytes(finder.done)} of ${megabytes(finder.total)} MB`
				: 'Preparing it for use...'}
		</p>
		<ProgressBar class="mt-2" label="Download" value={finder.done} max={finder.total} />
		<p class="text-muted mt-2 text-xs">You can close this window. The download goes on.</p>
	{:else if finder}
		<div class="text-soft space-y-3 text-sm">
			<p>
				This finds your characters on every page and who says each bubble, so the translator knows
				too. It is free, runs on this computer and is not part of the normal download.
			</p>
			<p>
				It uses Magi v2 by Ragav Sachdeva, Gyungin Shin and Andrew Zisserman. Its licence allows
				personal, research, non-commercial and not-for-profit use. <strong class="text-ink"
					>Don't use it for paid work.</strong
				>
				<a href={LICENCE} target="_blank" rel="noreferrer" class="text-primary underline">
					Read the licence
				</a>
			</p>
			<p>It comes straight from its author's page and takes up 263 MB once it is ready.</p>
		</div>
		{#if finder.problem}
			<p role="alert" class="text-danger mt-3 text-sm">{finder.problem}</p>
		{/if}
	{/if}
	{#if error}<p role="alert" class="text-danger mt-3 text-sm">{error}</p>{/if}
</Modal>
