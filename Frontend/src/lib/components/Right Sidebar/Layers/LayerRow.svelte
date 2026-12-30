<script lang="ts" module>
	import { layers } from '$lib/stores/Layers.svelte';
	import { canMove, type LayerNode, type Place } from '$lib/layers/tree';

	/** The row being dragged, and where it would land. */
	let dragged = $state<string | null>(null);
	let spot = $state<{ key: string; place: Place } | null>(null);
</script>

<script lang="ts">
	import BookImage from '@lucide/svelte/icons/book-image';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Eraser from '@lucide/svelte/icons/eraser';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Lock from '@lucide/svelte/icons/lock';
	import LockOpen from '@lucide/svelte/icons/lock-open';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Paintbrush from '@lucide/svelte/icons/paintbrush';
	import RectangleVertical from '@lucide/svelte/icons/rectangle-vertical';
	import SquareDashed from '@lucide/svelte/icons/square-dashed';
	import Type from '@lucide/svelte/icons/type';
	import Zap from '@lucide/svelte/icons/zap';
	import { editorState } from '$lib';

	interface Props {
		node: LayerNode;
		level: number;
		isUnfolded: boolean;
		onfold: () => void;
	}

	let { node, level, isUnfolded, onfold }: Props = $props();

	const ICONS = {
		panel: RectangleVertical,
		outside: SquareDashed,
		bubble: MessageCircle,
		sfx: Zap,
		text: Type,
		inside: MessageCircle,
		redrawing: Paintbrush,
		cleaned: Eraser,
		original: BookImage
	};

	let Icon = $derived(ICONS[node.kind]);
	/** Hiding it brings back what was cleaned. */
	let showsOriginal = $derived(
		['bubble', 'inside'].includes(node.kind) && !!editorState.activePage?.inpaintedUrl
	);
	let isBubble = $derived(['bubble', 'sfx', 'text', 'inside'].includes(node.kind));
	let isSelected = $derived(
		node.kind === 'panel'
			? layers.isEditingPanels && layers.activePanelId === node.id
			: (node.kind === 'bubble' || node.kind === 'sfx') && editorState.activeBubbleId === node.id
	);
	let canDrag = $derived(['panel', 'bubble', 'sfx'].includes(node.kind));
	let place = $derived(spot?.key === node.key ? spot.place : null);

	let isRenaming = $state(false);

	function select() {
		if (isBubble) editorState.activeBubbleId = node.id;
		else if (node.kind === 'panel') layers.activePanelId = node.id;
	}

	function rename(input: HTMLInputElement) {
		if (!isRenaming) return;
		isRenaming = false;
		if (input.value.trim() !== node.name) layers.rename(node.key, input.value);
	}

	function focus(input: HTMLInputElement) {
		input.focus();
		input.select();
	}

	function dragOver(e: DragEvent) {
		const moved = dragged ? layers.nodes.get(dragged) : undefined;
		if (!canMove(moved, node)) return;
		e.preventDefault();
		e.dataTransfer!.dropEffect = 'move';
		const isIntoGroup = moved!.kind !== 'panel' && ['panel', 'outside'].includes(node.kind);
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const half = e.clientY < box.top + box.height / 2 ? 'before' : 'after';
		spot = { key: node.key, place: isIntoGroup ? 'into' : half };
	}

	function drop(e: DragEvent) {
		e.preventDefault();
		if (dragged && spot) layers.move(dragged, spot.key, spot.place);
		dragged = spot = null;
	}

	/** Alt with the arrow keys moves a layer, for those who can't drag. */
	function handleKey(e: KeyboardEvent) {
		if (e.key === 'F2') isRenaming = true;
		const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
		if (!e.altKey || !step || !canDrag) return;
		e.preventDefault();
		const places = [...layers.nodes.values()].filter((n) => canMove(node, n) || n.key === node.key);
		const next = places[places.findIndex((n) => n.key === node.key) + step];
		if (!next) return;
		const isGroup = node.kind !== 'panel' && ['panel', 'outside'].includes(next.kind);
		if (!isGroup) layers.move(node.key, next.key, step < 0 ? 'before' : 'after');
		else if (step > 0) {
			const first = next.children[0];
			layers.move(node.key, (first ?? next).key, first ? 'before' : 'into');
		} else {
			// Past the top of its own panel: to the end of the one before.
			const groups = layers.tree.filter((n) => ['panel', 'outside'].includes(n.kind));
			const above = groups[groups.findIndex((n) => n.key === next.key) - 1];
			if (above) layers.move(node.key, above.key, 'into');
		}
	}
</script>

<li
	data-key={node.key}
	draggable={canDrag && !isRenaming}
	ondragstart={(e) => {
		dragged = node.key;
		e.dataTransfer!.effectAllowed = 'move';
		e.dataTransfer!.setData('text/plain', node.name); // Firefox drags nothing without it
	}}
	ondragover={dragOver}
	ondrop={drop}
	ondragend={() => (dragged = spot = null)}
	onpointerenter={() => (layers.pointedAt = node.key)}
	onpointerleave={() => (layers.pointedAt = null)}
	class={[
		'group relative flex h-8 shrink-0 items-center gap-1 rounded-md pr-1 text-sm',
		isSelected ? 'bg-accent/20' : 'hover:bg-well',
		place === 'into' && 'ring-accent-ink ring-2 ring-inset',
		dragged === node.key && 'opacity-40'
	]}
>
	{#if place === 'before' || place === 'after'}
		<div
			class="bg-accent-ink pointer-events-none absolute right-0 left-8 z-10 h-0.5 {place ===
			'before'
				? '-top-px'
				: '-bottom-px'}"
		></div>
	{/if}

	<button
		type="button"
		onclick={() => layers.toggle('hidden', node.key)}
		aria-pressed={!node.hidden}
		aria-label={`Show ${node.name}`}
		title={node.hidden
			? 'Show'
			: node.isHidden
				? 'Hidden, because what it is in is hidden'
				: showsOriginal
					? 'Hide, and show the original here unless you painted over it'
					: 'Hide on the page and in what you export'}
		class="hover:bg-control text-muted hover:text-ink rounded p-1.5"
	>
		{#if node.hidden}
			<EyeOff class="text-ink h-4 w-4" />
		{:else}
			<Eye class="h-4 w-4 {node.isHidden ? 'opacity-30' : ''}" />
		{/if}
	</button>

	<div style="width: {level * 14}px" class="shrink-0"></div>
	{#if node.children.length}
		<button
			type="button"
			onclick={onfold}
			aria-expanded={isUnfolded}
			aria-label={`Layers in ${node.name}`}
			class="text-muted hover:text-ink rounded p-0.5"
		>
			<ChevronRight class="h-3.5 w-3.5 transition-transform {isUnfolded ? 'rotate-90' : ''}" />
		</button>
	{:else}
		<div class="w-[18px] shrink-0"></div>
	{/if}

	{#if isRenaming}
		<Icon class="text-muted h-4 w-4 shrink-0" />
		<input
			use:focus
			value={node.name}
			maxlength="300"
			aria-label="Name of the layer"
			onblur={(e) => rename(e.currentTarget)}
			onkeydown={(e) => {
				if (e.key === 'Enter') rename(e.currentTarget);
				if (e.key === 'Escape') isRenaming = false;
			}}
			class="border-line-strong bg-surface text-ink min-w-0 flex-1 rounded border px-1 py-0.5 text-sm"
		/>
	{:else}
		<button
			type="button"
			onclick={select}
			ondblclick={() => (isRenaming = true)}
			onkeydown={handleKey}
			title={`${node.name}\nDouble-click to rename${canDrag ? ', drag to move' : ''}`}
			class="flex min-w-0 flex-1 items-center gap-2 rounded text-left {node.isHidden
				? 'text-faint'
				: 'text-ink'}"
		>
			<Icon class="text-muted h-4 w-4 shrink-0" />
			<span class="truncate {node.kind === 'panel' ? 'font-semibold' : ''}">{node.name}</span>
		</button>
	{/if}

	<button
		type="button"
		onclick={() => layers.toggle('locked', node.key)}
		aria-pressed={node.locked}
		aria-label={`Lock ${node.name}`}
		title={node.locked
			? 'Unlock'
			: node.isLocked
				? 'Locked, because what it is in is locked'
				: 'Lock, so that it can’t be changed'}
		class="hover:bg-control rounded p-1.5 {node.locked
			? 'text-ink'
			: node.isLocked
				? 'text-faint'
				: 'text-muted hover:text-ink opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}"
	>
		{#if node.isLocked}<Lock class="h-4 w-4" />{:else}<LockOpen class="h-4 w-4" />{/if}
	</button>
</li>
