<script lang="ts">
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { editorState } from '$lib';
	import { LARGE_PAGE, LARGER } from '$lib/export/enlarge';
	import { exportPages, type Product } from '$lib/export/exportPages';
	import { chapterFileName } from '$lib/export/fileName';
	import { editableFonts } from '$lib/export/pageFonts';
	import type { PsdOptions } from '$lib/export/psdLayouts';
	import { ModelsNotReady } from '$lib/stores/EditorApi';
	import type { MangaPage } from '$lib/stores/EditorTypes';
	import { timeLeft } from '$lib/stores/ModelSetup.svelte';
	import { toasts } from '$lib/stores/Toasts.svelte';
	import Modal from '../Library/Modal.svelte';
	import ProgressBar from '$lib/components/ui/ProgressBar.svelte';

	let { onclose }: { onclose: () => void } = $props();

	const PRODUCTS: { product: Product; name: string; about: string }[] = [
		{
			product: 'finished',
			name: 'Finished pages',
			about: 'PNG, ready to read'
		},
		{
			product: 'cleaned',
			name: 'Cleaned pages',
			about: 'PNG without any lettering'
		},
		{
			product: 'text',
			name: 'Lettering only',
			about: 'PNG with a see-through background'
		},
		{
			product: 'psd',
			name: 'Photoshop files',
			about: 'PSD with layers to edit'
		}
	];

	const SELECT =
		'bg-surface text-ink border-primary-border focus-visible:ring-accent-ink w-full min-w-0 rounded-lg border px-2 py-1.5 focus-visible:ring-2';

	const REMEMBERED = 'export_products';
	const LAYOUT = 'export_psd_layout';
	const LETTERING = 'export_psd_lettering';
	const DIALOGUE = 'export_psd_dialogue';
	const SIZE = 'export_size';
	const ART = 'export_art';

	let isWhole = $state(true);
	let chosen = $state<Product[]>(['finished']);
	let layout = $state<PsdOptions['layout']>('simple');
	let lettering = $state<PsdOptions['lettering']>('editable');
	let dialogue = $state<PsdOptions['dialogue']>('lines');
	let isLarger = $state(false);
	let usesAi = $state(true);
	onMount(() => {
		const remembered = (localStorage.getItem(REMEMBERED) ?? 'finished').split(',');
		chosen = PRODUCTS.map((p) => p.product).filter((product) => remembered.includes(product));
		if (localStorage.getItem(LAYOUT) === 'panels') layout = 'panels';
		if (localStorage.getItem(LETTERING) === 'pictures') lettering = 'pictures';
		if (localStorage.getItem(DIALOGUE) === 'boxes') dialogue = 'boxes';
		isLarger = localStorage.getItem(SIZE) === 'larger';
		usesAi = localStorage.getItem(ART) !== 'plain';
	});
	let working = $state<{ page: number; stop: AbortController; since: number } | null>(null);
	let secondsLeft = $state<number | null>(null);
	let failed = $state<MangaPage[]>([]);

	let pages = $derived(isWhole ? editorState.pages : [editorState.activePage!]);
	let hasArt = $derived(chosen.some((product) => product !== 'text'));
	let sizes = $derived.by(() => {
		const size = pages.length === 1 ? pages[0].size : undefined;
		if (!size) return `Pages over ${LARGE_PAGE} pixels keep their size.`;
		if (Math.max(size.width, size.height) > LARGE_PAGE)
			return 'This page is large and keeps its size.';
		const larger = [size.width, size.height].map((side) => side * LARGER);
		return `${size.width} × ${size.height} pixels become ${larger.join(' × ')}.`;
	});
	let hasVertical = $derived(
		chosen.includes('psd') &&
			lettering === 'editable' &&
			pages.some((p) => p.bubbles.some((b) => b.typeset?.writingMode === 'vertical'))
	);
	let notes = $derived.by(() => {
		const uncleaned = pages.filter((p) => !p.inpaintedUrl).length;
		const hiding = pages.filter((p) => p.layers.hidden.length).length;
		const some = (count: number, one: string, more: string) =>
			(pages.length === 1 ? 'This page ' : `${count} of these pages `) + (count === 1 ? one : more);
		return [
			uncleaned && some(uncleaned, 'is not cleaned yet.', 'are not cleaned yet.'),
			hiding &&
				some(hiding, 'has', 'have') +
					' hidden layers. They stay out of pictures, and are hidden in Photoshop too.',
			hasVertical && 'Vertical text stays a picture.'
		].filter(Boolean);
	});
	let fontNames = $derived(
		chosen.includes('psd') && lettering === 'editable' ? editableFonts(pages) : []
	);

	const nameOf = (page: MangaPage) => editorState.pages.indexOf(page) + 1;

	async function run() {
		const stop = new AbortController();
		failed = [];
		localStorage.setItem(REMEMBERED, chosen.join(','));
		if (chosen.includes('psd')) {
			localStorage.setItem(LAYOUT, layout);
			localStorage.setItem(LETTERING, lettering);
			localStorage.setItem(DIALOGUE, dialogue);
		}
		localStorage.setItem(SIZE, isLarger ? 'larger' : 'original');
		if (isLarger) localStorage.setItem(ART, usesAi ? 'ai' : 'plain');
		secondsLeft = null;
		working = { page: 0, stop, since: Date.now() };
		try {
			const missed = await exportPages(
				editorState.workspaceId,
				[...pages],
				PRODUCTS.map((p) => p.product).filter((product) => chosen.includes(product)),
				{
					name: chapterFileName(editorState.series?.name, editorState.workspaceName),
					psd: { layout, lettering, dialogue },
					larger: isLarger ? (usesAi ? 'ai' : 'plain') : null,
					onpage: showPage,
					signal: stop.signal
				}
			);
			if (missed.length) failed = missed;
			else if (!stop.signal.aborted) {
				toasts.success(
					pages.length === 1 ? 'The page is exported.' : `All ${pages.length} pages are exported.`
				);
				onclose();
			}
		} catch (error) {
			if (!(error instanceof ModelsNotReady)) throw error;
			toasts.info(error.message);
		} finally {
			working = null;
		}
	}

	function showPage(page: number) {
		if (!working) return;
		working.page = page;
		if (page) secondsLeft = ((Date.now() - working.since) / 1000 / page) * (pages.length - page);
	}

	onDestroy(() => working?.stop.abort());
</script>

<Modal
	title="Export"
	action="Export"
	isReady={chosen.length > 0}
	canStop
	onaction={run}
	onclose={() => (working ? working.stop.abort() : onclose())}
>
	<div class="flex flex-col gap-4">
		<div
			role="radiogroup"
			aria-label="Pages"
			class="border-primary-border bg-sunken flex rounded-lg border-2 p-0.5"
		>
			{#each [{ value: false, name: 'This page' }, { value: true, name: `Whole chapter (${editorState.pages.length})` }] as { value, name } (value)}
				<label
					class="has-focus-visible:ring-accent-ink flex-1 cursor-pointer rounded-md py-1.5 text-center text-sm font-semibold has-focus-visible:ring-2 {isWhole ===
					value
						? 'bg-accent text-on-accent shadow-sm'
						: 'text-muted hover:bg-well'}"
				>
					<input type="radio" bind:group={isWhole} value={value} class="sr-only" />
					{name}
				</label>
			{/each}
		</div>

		<div class="flex flex-col">
			{#each PRODUCTS as { product, name, about } (product)}
				<label
					class="hover:bg-well flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm"
				>
					<input
						type="checkbox"
						bind:group={chosen}
						value={product}
						class="accent-accent h-4 w-4 shrink-0"
					/>
					<span>
						<span class="text-ink font-semibold">{name}</span>
						<span class="text-muted ml-1">{about}</span>
					</span>
				</label>
			{/each}
		</div>

		<div class="flex flex-col gap-2">
			<div
				role="radiogroup"
				aria-label="Size"
				class="border-primary-border bg-sunken flex rounded-lg border-2 p-0.5"
			>
				{#each [{ value: false, name: 'Original size' }, { value: true, name: `${LARGER}× larger` }] as { value, name } (value)}
					<label
						class="has-focus-visible:ring-accent-ink flex-1 cursor-pointer rounded-md py-1.5 text-center text-sm font-semibold has-focus-visible:ring-2 {isLarger ===
						value
							? 'bg-accent text-on-accent shadow-sm'
							: 'text-muted hover:bg-well'}"
					>
						<input type="radio" bind:group={isLarger} value={value} class="sr-only" />
						{name}
					</label>
				{/each}
			</div>
			{#if isLarger}
				<p class="text-muted px-2 text-sm">{sizes}</p>
				{#if hasArt}
					<label
						class="hover:bg-well flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm"
					>
						<input type="checkbox" bind:checked={usesAi} class="accent-accent h-4 w-4 shrink-0" />
						<span>
							<span class="text-ink font-semibold">Sharpen the art with AI</span>
							<span class="text-muted ml-1">20 seconds or more a page</span>
						</span>
					</label>
				{/if}
			{/if}
		</div>

		{#if chosen.includes('psd')}
			<div class="bg-sunken border-line-soft grid gap-2 rounded-xl border p-3 text-sm">
				{#snippet choice(name: string, select: Snippet)}
					<label class="grid grid-cols-[5rem_1fr] items-center gap-2">
						<span class="text-ink font-semibold">{name}</span>
						{@render select()}
					</label>
				{/snippet}
				{#snippet layouts()}
					<select bind:value={layout} class={SELECT}>
						<option value="simple">Simple, all text in one folder</option>
						<option value="panels">By panel, with each bubble</option>
					</select>
				{/snippet}
				{#snippet programs()}
					<select bind:value={lettering} class={SELECT}>
						<option value="editable">Photoshop or Photopea</option>
						<option value="pictures">Clip Studio, Krita or GIMP</option>
					</select>
				{/snippet}
				{#snippet dialogues()}
					<select bind:value={dialogue} class={SELECT}>
						<option value="lines">Fixed lines</option>
						<option value="boxes">Text boxes that wrap</option>
					</select>
				{/snippet}
				{@render choice('Layout', layouts)}
				{@render choice('Made for', programs)}
				{#if lettering === 'editable'}{@render choice('Dialogue', dialogues)}{/if}
			</div>
		{/if}

		{#if notes.length || fontNames.length}
			<div class="text-soft flex flex-col gap-2 px-2 text-sm">
				{#each notes as note}<p>{note}</p>{/each}
				{#if fontNames.length}
					<p>
						To edit the text, install {fontNames.join(', ')}. If Photoshop asks to update the text
						layers, choose Update.
					</p>
				{/if}
			</div>
		{/if}

		{#if working}
			<div class="flex flex-col gap-1.5 px-2">
				<p role="status" class="text-soft text-sm">
					Page {working.page + 1} of {pages.length}{isLarger && secondsLeft !== null
						? `. ${timeLeft(secondsLeft)}`
						: ''}
				</p>
				<ProgressBar label="Export" value={working.page} max={pages.length} />
			</div>
		{:else if failed.length}
			<p role="alert" class="text-danger px-2 text-sm">
				{failed.length === pages.length
					? 'Nothing could be exported. Check that the server is running, then try again.'
					: `The rest is saved, but ${failed.length === 1 ? 'page' : 'pages'} ${failed.map(nameOf).join(', ')} could not be exported.`}
			</p>
		{/if}
	</div>
</Modal>
