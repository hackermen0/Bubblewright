<script lang="ts">
	import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Scissors from '@lucide/svelte/icons/scissors';
	import SquarePlus from '@lucide/svelte/icons/square-plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button, editorState, layers } from '$lib';
	import Loader from '$lib/components/ui/Loader.svelte';
	import type { PanelTool } from '$lib/stores/Layers.svelte';
	import ToolButton from './ToolButton.svelte';

	const TOOLS: { tool: PanelTool; name: string; hint: string; icon: typeof Scissors }[] = [
		{
			tool: 'edit',
			name: 'Edit',
			hint: 'click a panel, then drag its corners or sides. Double-click a side to add a corner, right-click a corner to delete it.',
			icon: MousePointer2
		},
		{ tool: 'draw', name: 'Draw', hint: 'drag to draw a new one', icon: SquarePlus },
		{ tool: 'cut', name: 'Cut', hint: 'drag a line across it to cut it in two', icon: Scissors },
		{ tool: 'delete', name: 'Delete', hint: 'click the one to delete', icon: Trash2 }
	];
</script>

{#each TOOLS as { tool, name, hint, icon } (tool)}
	<ToolButton
		id={`panels.${tool}`}
		icon={icon}
		text={name}
		hint={hint}
		tone={tool === 'delete' ? 'danger' : 'accent'}
		isActive={layers.panelTool === tool}
		onclick={() => (layers.panelTool = tool)}
	/>
{/each}
<div class="bg-control-strong mx-1 h-6 w-px"></div>
<button
	type="button"
	title="Replaces these panels with the ones found. You can undo it."
	onclick={() => layers.find(editorState.activePage!, true)}
	disabled={layers.isFinding}
	class="text-muted hover:bg-well flex items-center gap-2 rounded-lg p-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
>
	{#if layers.isFinding}
		<Loader class="size-5" />
	{:else}
		<RotateCcw class="h-5 w-5" />
	{/if}
	Find again
</button>
<Button size="sm" class="ml-1" onclick={() => (layers.isEditingPanels = false)}>Done</Button>
