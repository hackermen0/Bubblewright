<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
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
			about: 'PNG pictures with the lettering, ready to read'
		},
		{
			product: 'cleaned',
			name: 'Cleaned pages',
			about: 'PNG pictures after cleaning and redrawing, without any lettering'
		},
		{
			product: 'text',
			name: 'Lettering only',
			about: 'PNG pictures with a see-through background'
		},
		{
			product: 'psd',
			name: 'Photoshop files',
			about: 'Layered PSD files for editing in another program'
		}
	];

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
		if (!size || Math.max(size.width, size.height) > LARGE_PAGE) return '';
		const larger = [size.width, size.height].map((side) => side * LARGER);
		return `${size.width} × ${size.height} pixels become ${larger.join(' × ')}. `;
	});
	let notes = $derived.by(() => {
		const uncleaned = pages.filter((p) => !p.inpaintedUrl).length;
		const hiding = pages.filter((p) => p.layers.hidden.length).length;
		const some = (count: number, one: string, more: string) =>
			(pages.length === 1 ? 'This page ' : `${count} of these pages `) + (count === 1 ? one : more);
		return [
			uncleaned && some(uncleaned, 'is not cleaned yet.', 'are not cleaned yet.'),
			hiding &&
				some(hiding, 'has', 'have') +
					' hidden layers. They stay out of pictures, and are hidden in Photoshop too.'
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
	<div class="flex flex-col gap-5">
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

		<div class="flex flex-col gap-1">
			{#each PRODUCTS as { product, name, about } (product)}
				<label class="hover:bg-well flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2">
					<input
						type="checkbox"
						bind:group={chosen}
						value={product}
						class="accent-accent mt-0.5 h-4 w-4 shrink-0"
					/>
					<span class="flex flex-col">
						<span class="text-ink text-sm font-semibold">{name}</span>
						<span class="text-muted text-sm">{about}</span>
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
				<p class="text-muted px-2 text-sm">
					{sizes}Lettering is drawn again at the larger size. Pages over {LARGE_PAGE} pixels keep their
					size.
				</p>
				{#if hasArt}
					<label class="hover:bg-well flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2">
						<input
							type="checkbox"
							bind:checked={usesAi}
							class="accent-accent mt-0.5 h-4 w-4 shrink-0"
						/>
						<span class="flex flex-col">
							<span class="text-ink text-sm font-semibold">Sharpen the art with AI</span>
							<span class="text-muted text-sm"
								>Redraws lines and dots cleanly. It runs on this computer. The first time, small
								pages take about 20 seconds each, and large ones a minute or more.</span
							>
						</span>
					</label>
				{/if}
			{/if}
		</div>

		{#if chosen.includes('psd')}
			<div class="bg-sunken border-line-soft grid gap-3 rounded-xl border p-3 text-sm">
				<label class="grid gap-1">
					<span class="text-ink font-semibold">Layout</span>
					<select
						bind:value={layout}
						class="bg-surface text-ink border-primary-border focus-visible:ring-accent-ink rounded-lg border p-2 focus-visible:ring-2"
					>
						<option value="simple">Simple</option>
						<option value="panels">By panel</option>
					</select>
					<span class="text-muted"
						>{layout === 'simple'
							? 'Find dialogue by panel number above a complete cleaned page.'
							: 'Keep the folders and individual bubbles from the Layers panel.'}</span
					>
				</label>
				<label class="grid gap-1">
					<span class="text-ink font-semibold">Made for</span>
					<select
						bind:value={lettering}
						class="bg-surface text-ink border-primary-border focus-visible:ring-accent-ink rounded-lg border p-2 focus-visible:ring-2"
					>
						<option value="editable">Photoshop or Photopea</option>
						<option value="pictures">Clip Studio, Krita or GIMP</option>
					</select>
					<span class="text-muted"
						>{lettering === 'editable'
							? 'Edit horizontal dialogue. Vertical text stays a picture.'
							: 'Keep lettering and borders together as pictures on separate layers.'}</span
					>
				</label>
				{#if lettering === 'editable'}
					<label class="grid gap-1">
						<span class="text-ink font-semibold">Dialogue</span>
						<select
							bind:value={dialogue}
							class="bg-surface text-ink border-primary-border focus-visible:ring-accent-ink rounded-lg border p-2 focus-visible:ring-2"
						>
							<option value="lines">Fixed lines</option>
							<option value="boxes">Text boxes</option>
						</select>
						<span class="text-muted"
							>{dialogue === 'lines'
								? 'Shape the lines by hand. They only break where you break them.'
								: 'Words you add wrap at the edge of the bubble. The line breaks stay too.'}</span
						>
					</label>
				{/if}
			</div>
		{/if}

		{#if notes.length || fontNames.length}
			<div class="text-soft flex flex-col gap-2 px-2 text-sm">
				{#each notes as note}<p>{note}</p>{/each}
				{#if fontNames.length}
					<p>
						To edit the text in Photoshop, install {fontNames.length === 1
							? 'this font'
							: 'these fonts'} on your computer first: {fontNames.join(', ')}. If Photoshop asks to
						update the text layers when it opens a file, choose Update.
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
