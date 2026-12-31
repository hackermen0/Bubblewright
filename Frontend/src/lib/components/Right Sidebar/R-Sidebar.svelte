<script lang="ts">
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import { Layers, TranslationPanel, DetectionPanel, RedrawingPanel, TypesettingPanel, QualityPanel } from '$lib';
	import { editorState } from '$lib';
</script>

<ScrollArea class="h-full w-full">
	<div class="flex flex-col gap-10 p-4">
		<Layers />
		{#if editorState.activeSession === 'detection'}
			<DetectionPanel />
		{/if}
		{#if editorState.activeSession === 'translation'}
			<TranslationPanel />
		{/if}
		{#if editorState.activeSession === 'redrawing'}
			<RedrawingPanel />
		{/if}
		{#if editorState.activeSession === 'typesetting'}
			<TypesettingPanel />
		{/if}
		{#if editorState.activeSession === 'quality'}
			<QualityPanel />
		{/if}
	</div>
</ScrollArea>
