<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LayersIcon from '@lucide/svelte/icons/layers';
	import Loader from '$lib/components/ui/Loader.svelte';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left';
	import { onMount, untrack } from 'svelte';
	import { Button, editorState, layers } from '$lib';
	import type { LayerNode } from '$lib/layers/tree';
	import LayerRow from './LayerRow.svelte';

	const CLOSED = 'layers_closed';

	let isOpen = $state(true);
	onMount(() => (isOpen = localStorage.getItem(CLOSED) !== 'true'));
	let list = $state<HTMLDivElement>();
	/** Groups that were opened or closed by hand. Panels start open, and bubbles closed. */
	let folded = $state<Record<string, boolean>>({});

	let page = $derived(editorState.activePage);

	$effect(() => {
		if (page?.detected && !page.panels) untrack(() => layers.find(page));
	});

	const isUnfolded = (node: LayerNode) => folded[node.key] ?? node.kind !== 'bubble';

	function toggleOpen() {
		isOpen = !isOpen;
		localStorage.setItem(CLOSED, String(!isOpen));
	}

	// The list follows what is selected on the page, without moving the rest of the sidebar.
	$effect(() => {
		const row = list?.querySelector<HTMLElement>(
			`[data-key="bubble-${editorState.activeBubbleId}"]`
		);
		if (!list || !row) return;
		const [at, view] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
		if (at.top < view.top) list.scrollTop += at.top - view.top;
		else if (at.bottom > view.bottom) list.scrollTop += at.bottom - view.bottom;
	});
</script>

{#snippet rows(nodes: LayerNode[], level: number)}
	{#each nodes as node (node.key)}
		<LayerRow
			node={node}
			level={level}
			isUnfolded={isUnfolded(node)}
			onfold={() => (folded[node.key] = !isUnfolded(node))}
		/>
		{#if node.children.length && isUnfolded(node)}{@render rows(node.children, level + 1)}{/if}
	{/each}
{/snippet}

<section
	aria-label="Layers"
	class="border-primary-border ring-accent bg-surface flex h-auto flex-col gap-3 rounded-lg border-2 p-4 ring-1"
>
	<div class="flex flex-row items-center justify-between gap-2">
		<button
			type="button"
			onclick={toggleOpen}
			aria-expanded={isOpen}
			class="text-ink ml-1 flex flex-row items-center gap-3 rounded font-semibold"
		>
			<LayersIcon class="h-5 w-5" />
			Layers
			<ChevronDown class="text-muted h-4 w-4 transition-transform {isOpen ? '' : '-rotate-90'}" />
		</button>
		{#if page}
			<Button
				variant="ghost"
				size="sm"
				class="h-8 px-2 text-xs"
				title="Draw, reshape, cut or delete the panels of this page"
				aria-pressed={layers.isEditingPanels}
				onclick={() => (layers.isEditingPanels = !layers.isEditingPanels)}
			>
				<PanelsTopLeft />{layers.isEditingPanels ? 'Done' : 'Edit panels'}
			</Button>
		{/if}
	</div>

	{#if isOpen}
		{#if page}
			<!-- As wide as the panel, so that the bar stands beside the rows. -->
			<ScrollArea bind:ref={list} class="-mr-4 -ml-2 max-h-80" contentClass="pr-2">
				<ul class="flex flex-col">
					{@render rows(layers.tree, 0)}
				</ul>
			</ScrollArea>
			{#if layers.isFinding}
				<p role="status" class="text-muted flex items-center gap-2 px-1 text-xs">
					<Loader />Finding the panels...
				</p>
			{:else if !page.detected}
				<p class="text-muted px-1 text-xs">
					Panels and bubbles show up here once the bubbles are detected.
				</p>
			{/if}
		{:else}
			<p class="text-muted px-1 text-sm">Open a chapter to see the layers of its pages.</p>
		{/if}
	{/if}
</section>
