<script lang="ts">
	import Hand from '@lucide/svelte/icons/hand';
	import Eraser from '@lucide/svelte/icons/eraser';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import History from '@lucide/svelte/icons/history';
	import Bandage from '@lucide/svelte/icons/bandage';
	import Stamp from '@lucide/svelte/icons/stamp';
	import { keyNames } from '$lib/shortcuts/keys';
	import { editorState } from '$lib/stores/Editor.svelte';
	import { layers } from '$lib/stores/Layers.svelte';
	import { shortcuts } from '$lib/stores/Shortcuts.svelte';
	import ToolButton from './ToolButton.svelte';

	let tool = $derived(editorState.activeRedrawingTool);

	const presetColors = [
		'#ffffff',
		'#f5f5f5',
		'#e0e0e0',
		'#c0c0c0',
		'#000000',
		'#f5e6d3',
		'#ffe4c4',
		'#fdf5e6'
	];

	function undoLastStroke() {
		if (!editorState.activePage || editorState.activePage.redrawingStrokes.length === 0) return;
		editorState.activePage.redrawingStrokes.pop();
		editorState.saveRedrawingStrokes();
	}

	function handleKey(e: KeyboardEvent) {
		const step = shortcuts.matches(e, 'redrawing.larger')
			? 2
			: shortcuts.matches(e, 'redrawing.smaller')
				? -2
				: 0;
		if (!step) return;
		e.preventDefault();
		editorState.brushSize = Math.min(200, Math.max(1, editorState.brushSize + step));
	}
</script>

<svelte:window onkeydown={handleKey} />

<ToolButton
	id="redrawing.pan"
	icon={Hand}
	hint="moves the page only"
	isActive={tool === 'pan'}
	onclick={() => editorState.setRedrawingTool('pan')}
/>
<ToolButton
	id="redrawing.eraser"
	icon={Eraser}
	isActive={tool === 'eraser'}
	onclick={() => editorState.setRedrawingTool('eraser')}
/>
<ToolButton
	id="redrawing.magic-eraser"
	icon={Eraser}
	isMagic
	tone="danger"
	hint="brush over lettering, and only the letters go"
	isActive={tool === 'magic-eraser'}
	onclick={() => editorState.setRedrawingTool('magic-eraser')}
/>
<ToolButton
	id="redrawing.restore"
	icon={History}
	tone="info"
	hint="brings back the original picture"
	isActive={tool === 'restore'}
	onclick={() => editorState.setRedrawingTool('restore')}
/>
<ToolButton
	id="redrawing.magic-restore"
	icon={History}
	isMagic
	tone="info"
	hint="brings back the original art, but not the letters"
	isActive={tool === 'magic-restore'}
	onclick={() => editorState.setRedrawingTool('magic-restore')}
/>
<ToolButton
	id="redrawing.heal"
	icon={Bandage}
	tone="ok"
	hint="{keyNames('Ctrl')}+click to choose what it copies from"
	isActive={tool === 'heal'}
	onclick={() => editorState.setRedrawingTool('heal')}
/>
<ToolButton
	id="redrawing.clone"
	icon={Stamp}
	tone="heal"
	hint="{keyNames('Alt')}+click to choose what it copies from"
	isActive={tool === 'clone'}
	onclick={() => editorState.setRedrawingTool('clone')}
/>

<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

<!-- Brush size slider -->
<div class="flex w-28 flex-col gap-1 px-1">
	<div class="flex w-full items-center justify-between">
		<span class="text-xs font-medium text-muted">Size</span>
		<span class="text-accent-ink text-xs font-bold">{editorState.brushSize}</span>
	</div>
	<input
		type="range"
		min="1"
		max="100"
		bind:value={editorState.brushSize}
		class="accent-accent h-1 w-full cursor-pointer appearance-none rounded-lg bg-control"
	/>
</div>

<!-- Color presets (only visible for eraser tool) -->
{#if editorState.activeRedrawingTool === 'eraser'}
	<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

	<div class="flex flex-row items-center gap-1.5 px-1">
		{#each presetColors as color}
			<!-- svelte-ignore a11y_consider_explicit_label -->
			<button
				onclick={() => (editorState.brushColor = color)}
				class="h-5 w-5 flex-shrink-0 rounded-full border-2 transition-all {editorState.brushColor ===
				color
					? 'border-accent scale-125 shadow-md'
					: 'border-line-strong hover:scale-110 hover:border-line-heavy'}"
				style="background-color: {color};"
				title={color}
			></button>
		{/each}

		<!-- Custom color picker -->
		<div class="relative h-5 w-5 flex-shrink-0">
			<input
				type="color"
				bind:value={editorState.brushColor}
				class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
				title="Pick custom color"
			/>
			<div
				class="pointer-events-none h-5 w-5 overflow-hidden rounded-full border-2 border-dashed border-line-heavy"
				style="background: conic-gradient(red, yellow, lime, aqua, blue, magenta, red);"
			></div>
		</div>
	</div>
{/if}

{#if tool === 'magic-eraser'}
	<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

	<label
		class="flex cursor-pointer items-center gap-1.5 px-1 text-xs font-semibold whitespace-nowrap text-soft"
		title="Turn this off to redraw everything under the brush, such as marks left by cleaning"
	>
		<input
			type="checkbox"
			bind:checked={editorState.erasesLettersOnly}
			class="accent-accent rounded border-line-strong"
		/>
		Letters only
	</label>
{/if}

<!-- Hardness slider (only visible for heal tool) -->
{#if editorState.activeRedrawingTool === 'heal'}
	<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

	<div class="flex w-24 flex-col gap-1 px-1">
		<div class="flex w-full items-center justify-between">
			<span class="text-xs font-medium text-muted">Hardness</span>
			<span class="text-xs font-bold text-ok">{Math.round(editorState.healBrushHardness * 100)}%</span>
		</div>
		<input
			type="range"
			min="0"
			max="100"
			value={Math.round(editorState.healBrushHardness * 100)}
			oninput={(e) => { editorState.healBrushHardness = parseInt(e.currentTarget.value) / 100; }}
			class="accent-ok h-1 w-full cursor-pointer appearance-none rounded-lg bg-control"
		/>
	</div>

	<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

	<!-- Source mode badge -->
	<div class="flex items-center gap-1.5 px-1">
		<span
			class="rounded-full px-2 py-0.5 text-xs font-semibold {editorState.healSourceMode === 'manual'
				? 'bg-warn-tint text-warn'
				: 'bg-ok-tint text-ok'}"
		>
			{editorState.healSourceMode === 'manual' ? 'Manual' : 'Auto'}
		</span>
		{#if editorState.healSourceMode === 'manual' && editorState.healSourceAnchor}
			<button
				onclick={() => { editorState.healSourceMode = 'auto'; editorState.healSourceAnchor = null; }}
				class="text-xs text-faint hover:text-soft transition-colors"
				title="Reset to auto mode"
			>
				✕
			</button>
		{/if}
	</div>
{/if}

{#if editorState.activeRedrawingTool === 'clone'}
	<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

	<div class="flex items-center gap-1.5 px-1">
		<label class="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-soft">
			<input
				type="checkbox"
				bind:checked={editorState.cloneAligned}
				class="rounded border-line-strong text-heal focus:ring-heal"
			/>
			Aligned
		</label>
		<span
			class="rounded-full px-2 py-0.5 text-xs font-semibold {editorState.cloneSource
				? 'bg-heal-tint text-heal'
				: 'bg-well text-strong'}"
		>
			{editorState.cloneSource ? 'Source Set' : 'Alt+Click Source'}
		</span>
		{#if editorState.cloneSource}
			<button
				onclick={() => { editorState.cloneSource = null; editorState.initialCloneSource = null; editorState.cloneDelta = null; }}
				class="text-xs text-faint hover:text-soft transition-colors"
				title="Reset clone source"
			>
				✕
			</button>
		{/if}
	</div>
{/if}

{#if !layers.canRedraw}
	<span class="text-soft px-1 text-xs whitespace-nowrap">
		Redrawing is {layers.isLocked('redrawing') ? 'locked' : 'hidden'} in Layers
	</span>
{/if}

<div class="mx-1 my-auto h-6 w-px bg-control-strong"></div>

<!-- Undo last stroke -->
<button
	onclick={undoLastStroke}
	class="rounded-lg p-2 text-muted transition-colors hover:bg-well disabled:pointer-events-none disabled:opacity-30"
	title="Undo Last Stroke"
	disabled={!layers.canRedraw || !editorState.activePage?.redrawingStrokes.length}
>
	<Undo2 class="h-5 w-5" />
</button>
