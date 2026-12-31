<script lang="ts">
	import { editorState } from '$lib';
	import TranslatorWait from '$lib/components/ui/TranslatorWait.svelte';

	let wait = $derived(editorState.translationWait);
</script>

{#if wait}
	<TranslatorWait
		since={wait.since}
		halfPrice={wait.halfPrice}
		translator={wait.translator}
		onend={(how) => editorState.endTranslationWait(how)}
	>
		{#if wait.page.pageId !== editorState.activePageId}
			<span class="text-muted block">For another page: {wait.page.originalFilename}</span>
		{/if}
	</TranslatorWait>
{/if}
