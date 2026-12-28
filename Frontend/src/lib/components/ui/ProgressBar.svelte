<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		value: number;
		max?: number;
		/** What is progressing, for screen readers. */
		label: string;
		/** It stopped before it was done. */
		hasStopped?: boolean;
		class?: string;
	}

	let { value, max = 100, label, hasStopped = false, class: className = '' }: Props = $props();

	let percent = $derived(max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0);
</script>

<div
	role="progressbar"
	aria-label={label}
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={Math.round(percent)}
	class={cn('bg-control relative h-2 w-full overflow-hidden rounded-full', className)}
>
	<div
		class="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none {hasStopped
			? 'bg-line-heavy'
			: 'bg-accent-ink'}"
		style:width="{percent}%"
	></div>
	<!-- Shows that it is still working when a step takes long. -->
	{#if !hasStopped && percent < 100}<div class="gleam"></div>{/if}
</div>

<style>
	.gleam {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in oklab, var(--color-surface) 55%, transparent),
			transparent
		);
		animation: pass 1.8s ease-in-out infinite;
	}

	@keyframes pass {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(100%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.gleam {
			display: none;
		}
	}
</style>
