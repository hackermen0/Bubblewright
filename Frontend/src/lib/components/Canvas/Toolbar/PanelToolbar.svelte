<script lang="ts">
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Scissors from '@lucide/svelte/icons/scissors';
	import SquarePlus from '@lucide/svelte/icons/square-plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button, editorState, layers } from '$lib';
	import type { PanelTool } from '$lib/stores/Layers.svelte';

	const TOOLS: { tool: PanelTool; name: string; title: string; icon: typeof Scissors }[] = [
		{
			tool: 'edit',
			name: 'Edit',
			title:
				'Click a panel, then drag its corners or sides. Double-click a side to add a corner, right-click a corner to delete it.',
			icon: MousePointer2
		},
		{ tool: 'draw', name: 'Draw', title: 'Drag to draw a new panel', icon: SquarePlus },
		{
			tool: 'cut',
			name: 'Cut',
			title: 'Drag a line across a panel to cut it in two',
			icon: Scissors
		},
		{ tool: 'delete', name: 'Delete', title: 'Click a panel to delete it', icon: Trash2 }
	];
</script>

<div
	class="border-line bg-surface absolute bottom-6 left-1/2 z-50 flex -translate-x-1/2 flex-row items-center gap-1 rounded-xl border px-3 py-2 whitespace-nowrap shadow-2xl"
>
	{#each TOOLS as { tool, name, title, icon: Icon } (tool)}
		<button
			type="button"
			title={title}
			aria-pressed={layers.panelTool === tool}
			onclick={() => (layers.panelTool = tool)}
			class="flex items-center gap-2 rounded-lg p-2 text-xs font-semibold transition-colors {layers.panelTool ===
			tool
				? 'bg-accent/15 text-accent-ink'
				: 'text-muted hover:bg-well'}"
		>
			<Icon class="h-5 w-5" />
			{name}
		</button>
	{/each}
	<div class="bg-control-strong mx-1 my-auto h-6 w-px"></div>
	<button
		type="button"
		title="Replaces these panels with the ones found. You can undo it."
		onclick={() => layers.find(editorState.activePage!, true)}
		disabled={layers.isFinding}
		class="text-muted hover:bg-well flex items-center gap-2 rounded-lg p-2 text-xs font-semibold transition-colors disabled:opacity-50"
	>
		{#if layers.isFinding}
			<Loader2 class="h-5 w-5 animate-spin" />
		{:else}
			<RotateCcw class="h-5 w-5" />
		{/if}
		Find again
	</button>
	<Button size="sm" class="ml-1" onclick={() => (layers.isEditingPanels = false)}>Done</Button>
</div>
