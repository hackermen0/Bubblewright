<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Info from '@lucide/svelte/icons/info';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import X from '@lucide/svelte/icons/x';
	import { prefersReducedMotion } from 'svelte/motion';
	import { timeFor, type Toast } from '$lib/stores/Toasts.svelte';

	let { toast, onclose }: { toast: Toast; onclose: () => void } = $props();

	const LOOKS = {
		error: { icon: TriangleAlert, color: 'bg-danger-tint text-danger' },
		success: { icon: CircleCheck, color: 'bg-accent/20 text-accent-ink' },
		info: { icon: Info, color: 'bg-accent/20 text-accent-ink' }
	};

	let look = $derived(LOOKS[toast.kind]);
	let node: HTMLElement;
	let isPointedAt = $state(false);
	let hasFocus = $state(false);
	let visibility = $state<DocumentVisibilityState>('visible');

	// It doesn't go away while it is being read, or while the user is in another tab.
	$effect(() => {
		toast.times;
		const time = timeFor(toast);
		if (time === null || isPointedAt || hasFocus || visibility === 'hidden') return;
		const timer = setTimeout(onclose, time);
		return () => clearTimeout(timer);
	});

	// The same message again: a nudge shows that it is new.
	$effect(() => {
		if (toast.times === 1 || prefersReducedMotion.current) return;
		node.animate(
			{ transform: ['none', 'translateX(-6px)', 'translateX(5px)', 'translateX(-2px)', 'none'] },
			{ duration: 320, easing: 'ease-out' }
		);
	});
</script>

<svelte:document bind:visibilityState={visibility} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={node}
	role={toast.kind === 'error' ? 'alert' : 'status'}
	class="border-accent bg-surface text-ink pointer-events-auto relative flex w-full items-start gap-3 rounded-2xl border-2 p-3 text-sm shadow-xl"
	onpointerenter={() => (isPointedAt = true)}
	onpointerleave={() => (isPointedAt = false)}
	onfocusin={() => (hasFocus = true)}
	onfocusout={() => (hasFocus = false)}
>
	<span class="flex size-8 shrink-0 items-center justify-center rounded-full {look.color}">
		<look.icon class="size-4.5" aria-hidden="true" />
	</span>
	<div class="flex min-w-0 flex-1 flex-col items-start gap-2 py-1.5">
		<p class="max-w-full break-words">{toast.text}</p>
		{#if toast.action}
			{@const { label, run } = toast.action}
			<button
				type="button"
				class="bg-accent text-on-accent hover:bg-accent/85 focus-visible:ring-accent-ink cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold focus-visible:ring-2 focus-visible:outline-none"
				onclick={() => {
					onclose();
					run();
				}}
			>
				{label}
			</button>
		{/if}
	</div>
	<button
		type="button"
		aria-label="Close this message"
		class="text-muted hover:bg-well hover:text-ink focus-visible:ring-accent-ink cursor-pointer rounded-md p-1.5 focus-visible:ring-2 focus-visible:outline-none"
		onclick={onclose}
	>
		<X class="size-4" />
	</button>
</div>
