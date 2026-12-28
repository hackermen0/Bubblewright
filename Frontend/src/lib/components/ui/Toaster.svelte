<script lang="ts">
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';
	import { toasts } from '$lib/stores/Toasts.svelte';
	import Toast from './Toast.svelte';

	let duration = $derived(prefersReducedMotion.current ? 0 : 200);

	/** Clicks here are no clicks outside of an open window, which would close it. */
	function keepWindowsOpen(node: HTMLElement) {
		node.addEventListener('pointerdown', (e) => e.stopPropagation());
	}
</script>

<!-- Over the right sidebar, where most buttons are, and not over the page. Above every window. -->
<div
	use:keepWindowsOpen
	role="region"
	aria-label="Messages"
	class="pointer-events-none fixed top-[4.25rem] right-4 z-[110] flex w-[366px] max-w-[calc(100vw-2rem)] flex-col gap-3"
>
	{#each toasts.list as toast (toast.id)}
		<div animate:flip={{ duration }} in:fly={{ y: -16, duration }} out:fade={{ duration }}>
			<Toast toast={toast} onclose={() => toasts.close(toast.id)} />
		</div>
	{/each}
</div>
