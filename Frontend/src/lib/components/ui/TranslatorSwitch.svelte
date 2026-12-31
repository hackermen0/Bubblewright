<script lang="ts">
	import { field } from '$lib/components/Library/field';
	import type { TranslatorId } from '$lib/stores/TranslationSettings';
	import { translators } from '$lib/stores/Translators.svelte';

	let { disabled = false }: { disabled?: boolean } = $props();

	let current = $derived(translators.current);
</script>

{#if translators.ready.length > 1}
	<label class="text-soft flex items-center gap-3 text-sm">
		<span class="shrink-0">Translate with</span>
		<select
			class="{field} min-w-0 flex-1 text-sm"
			value={current?.id ?? ''}
			disabled={disabled}
			onchange={(e) => translators.use(e.currentTarget.value as TranslatorId)}
		>
			{#if !current}<option value="" disabled>Choose one</option>{/if}
			{#each translators.ready as { id, name } (id)}
				<option value={id}>{name}</option>
			{/each}
		</select>
	</label>
{/if}
