<script lang="ts">
	import Scissors from '@lucide/svelte/icons/scissors';
	import MoveLetter from '@lucide/svelte/icons/a-large-small';
	import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
	import Move from '@lucide/svelte/icons/move';
	import Type from '@lucide/svelte/icons/type';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { editorState, DEFAULT_TYPESET_STYLE } from '$lib/stores/Editor.svelte';
	import type { MangaBubble } from '$lib/stores/Editor.svelte';
	import type { Point } from '$lib/stores/EditorTypes';
	import Scan from '@lucide/svelte/icons/scan-line';
	import { historyManager, layers } from '$lib';
	import { centreOf } from '$lib/export/textLayout';
	import ToolButton from './ToolButton.svelte';
	import { directionOf, rejoin, splitInTwo, splitShape } from '$lib/export/splitShape';

	let tool = $derived(editorState.activeTypesettingTool);
	let isSplitting = $state(false);
	let splitText1 = $state('');
	let splitText2 = $state('');
	let splitDirection = $state<'vertical' | 'horizontal'>('vertical');

	let activeBubble = $derived(
		editorState.activePage?.bubbles.find((b) => b.id === editorState.activeBubbleId)
	);

	let hasSfx = $derived(
		editorState.activePage?.bubbles.some((b) => b.typeset?.sfx && b.en_text?.trim()) ?? false
	);

	function handleStartSplit() {
		if (!activeBubble) return;
		if (isSplitting) {
			isSplitting = false;
			return;
		}
		[splitText1, splitText2] = splitInTwo(activeBubble.en_text || '');
		splitDirection = directionOf(activeBubble.points);
		isSplitting = true;
	}

	async function handleConfirmSplit() {
		if (!activeBubble || !editorState.activePage) return;

		const page = editorState.activePage;
		historyManager.recordState(page.pageId);
		const [points1, points2] = splitShape(activeBubble.points, splitDirection);

		// A copy for each half, so that changing one leaves the other alone.
		const style = () => $state.snapshot(activeBubble.typeset) ?? { ...DEFAULT_TYPESET_STYLE };
		const originalId = activeBubble.id;
		const newId = Math.max(...page.bubbles.map((b) => b.id), 0) + 1;

		const bubble1: MangaBubble = {
			id: originalId,
			points: points1,
			ja_text: activeBubble.ja_text,
			en_text: splitText1,
			is_sfx: activeBubble.is_sfx,
			typeset: style()
		};

		const bubble2: MangaBubble = {
			id: newId,
			points: points2,
			ja_text: '',
			en_text: splitText2,
			is_sfx: activeBubble.is_sfx,
			typeset: style()
		};

		const index = page.bubbles.findIndex((b) => b.id === originalId);
		if (index !== -1) {
			page.bubbles.splice(index, 1, bubble1, bubble2);
			editorState.activeBubbleId = bubble1.id;
		}

		isSplitting = false;
		await editorState.saveTypesetting();
		await editorState.saveBubbles();
	}

	/** The bubble that the selected one was cut from, and their outline before that. */
	let otherHalf = $derived.by(() => {
		if (!activeBubble) return null;
		for (const bubble of editorState.activePage?.bubbles ?? []) {
			if (bubble.id === activeBubble.id) continue;
			const outline = rejoin(activeBubble.points, bubble.points);
			if (outline) return { bubble, outline };
		}
		return null;
	});

	/** Cuts two halves again where the bubbles really meet. Their texts and styles stay. */
	async function handleCutAgain() {
		if (!activeBubble || !otherHalf || !editorState.activePage) return;
		historyManager.recordState(editorState.activePage.pageId);
		const { bubble: other, outline } = otherHalf;
		const [first, second] = splitShape(outline, directionOf(outline));
		const [here, there] = [activeBubble.points, other.points].map(centreOf);
		const far = (points: Point[], to: Point) => {
			const { x, y } = centreOf(points);
			return Math.hypot(x - to.x, y - to.y);
		};
		const isFirst = far(first, here) + far(second, there) <= far(second, here) + far(first, there);
		activeBubble.points = isFirst ? first : second;
		other.points = isFirst ? second : first;
		for (const bubble of [activeBubble, other]) {
			// Text that was moved to make up for the wrong shape belongs in the middle again
			if (bubble.typeset) Object.assign(bubble.typeset, { offsetX: 0, offsetY: 0 });
		}
		await editorState.saveTypesetting();
		await editorState.saveBubbles();
	}
</script>

{#if isSplitting && activeBubble}
	<div class="absolute bottom-full left-1/2 z-50 mb-3 flex w-80 -translate-x-1/2 flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-2xl select-none">
		<p class="font-semibold text-sm text-ink">Split Speech Bubble</p>
		
		<!-- Bubble 1 Text -->
		<div class="flex flex-col gap-1">
			<span class="text-[10px] font-bold uppercase text-faint">Read first ({splitDirection === 'vertical' ? 'top' : 'right'})</span>
			<textarea
				bind:value={splitText1}
				class="border-line w-full resize-none rounded-lg border bg-surface px-2 py-1.5 text-xs text-ink focus:outline-accent focus:ring-1 focus:ring-accent"
				rows="2"
				placeholder="Text for first bubble..."
			></textarea>
		</div>

		<!-- Bubble 2 Text -->
		<div class="flex flex-col gap-1">
			<span class="text-[10px] font-bold uppercase text-faint">Read second ({splitDirection === 'vertical' ? 'bottom' : 'left'})</span>
			<textarea
				bind:value={splitText2}
				class="border-line w-full resize-none rounded-lg border bg-surface px-2 py-1.5 text-xs text-ink focus:outline-accent focus:ring-1 focus:ring-accent"
				rows="2"
				placeholder="Text for second bubble..."
			></textarea>
		</div>

		<!-- Split Direction -->
		<div class="flex flex-col gap-1">
			<span class="text-[10px] font-bold uppercase text-faint">Split Direction</span>
			<div class="flex flex-row gap-2 border border-line rounded-lg p-0.5 bg-sunken">
				<button
					onclick={() => splitDirection = 'vertical'}
					class="flex-1 py-1 text-xs font-medium rounded-md transition-colors {splitDirection === 'vertical' ? 'bg-accent text-on-accent shadow-sm' : 'text-muted hover:bg-well hover:text-strong'}"
				>
					Top / Bottom
				</button>
				<button
					onclick={() => splitDirection = 'horizontal'}
					class="flex-1 py-1 text-xs font-medium rounded-md transition-colors {splitDirection === 'horizontal' ? 'bg-accent text-on-accent shadow-sm' : 'text-muted hover:bg-well hover:text-strong'}"
				>
					Left / Right
				</button>
			</div>
		</div>

		<!-- Action Buttons -->
		<div class="flex flex-row gap-2 mt-1">
			<button
				onclick={handleConfirmSplit}
				class="flex-1 py-1.5 bg-accent text-on-accent text-xs font-semibold rounded-lg hover:bg-accent/90 transition-colors shadow-sm cursor-pointer"
			>
				Confirm
			</button>
			<button
				onclick={() => isSplitting = false}
				class="flex-1 py-1.5 border border-line text-soft text-xs font-semibold rounded-lg hover:bg-sunken transition-colors cursor-pointer"
			>
				Cancel
			</button>
		</div>
	</div>
{/if}

<ToolButton
	id="typesetting.select"
	icon={MousePointer2}
	isActive={tool === 'select'}
	onclick={() => editorState.setTypesettingTool('select')}
/>
<ToolButton
	id="typesetting.drag"
	icon={Move}
	isActive={tool === 'drag'}
	onclick={() => editorState.setTypesettingTool('drag')}
/>
<ToolButton
	id="typesetting.letters"
	icon={MoveLetter}
	hint={hasSfx ? 'also turn or resize them' : 'style a sound effect on this page first'}
	isActive={tool === 'letters'}
	disabled={!hasSfx && tool !== 'letters'}
	onclick={() => editorState.setTypesettingTool('letters')}
/>
<ToolButton
	id="typesetting.text"
	icon={Type}
	isActive={tool === 'text'}
	onclick={() => editorState.setTypesettingTool('text')}
/>
<ToolButton
	id="typesetting.edit"
	icon={Pencil}
	hint="double-click the outline to add a point, right-click a point to delete it"
	isActive={tool === 'edit'}
	onclick={() => editorState.setTypesettingTool('edit')}
/>
<ToolButton
	id="typesetting.delete"
	icon={Trash2}
	tone="danger"
	isActive={tool === 'delete'}
	onclick={() => editorState.setTypesettingTool('delete')}
/>
<div class="bg-control-strong mx-1 h-6 w-px"></div>
<ToolButton
	id="typesetting.split"
	icon={Scissors}
	text="Split Bubble"
	hint={activeBubble ? undefined : 'select one on the page first'}
	isActive={isSplitting}
	disabled={!activeBubble || layers.isAnyLocked(activeBubble)}
	onclick={handleStartSplit}
/>
{#if otherHalf && !layers.isAnyLocked(activeBubble) && !layers.isAnyLocked(otherHalf.bubble)}
	<button
		onclick={handleCutAgain}
		class="p-2 rounded-lg transition-colors flex items-center gap-2 text-muted hover:bg-well hover:text-strong"
		title="Cut these two bubbles again, where they really meet"
	>
		<Scan class="w-5 h-5" />
		<span class="text-xs font-medium pr-1 whitespace-nowrap">Fix Cut</span>
	</button>
{/if}
