<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		class?: string;
		/** What is going on, for screen readers. Only needed where no text next to it says so. */
		label?: string;
	}

	let { class: className = '', label }: Props = $props();
</script>

<!-- The bubble of the app's icon, saying "...". It takes the colour of the theme, unless the button
that it is on has its own: see --loader in Button.svelte. -->
<svg
	data-loader
	viewBox="28 41 200 200"
	class={cn('size-6 shrink-0 text-[var(--loader,var(--color-accent-ink))]', className)}
	fill="currentColor"
	role={label ? 'status' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : true}
>
	<path
		d="M128 62c52 0 88 26 88 62s-36 62-88 62c-6 0-12 0-18-1-12 16-28 26-50 32 8-14 12-26 12-40-20-11-32-30-32-53 0-36 36-62 88-62z"
		fill-opacity="0.15"
		stroke="currentColor"
		stroke-width="15"
		stroke-linejoin="round"
	></path>
	{#each [86, 128, 170] as x, i}
		<circle cx={x} cy="126" r="15" style:animation-delay="{i * 0.16}s"></circle>
	{/each}
</svg>

<style>
	circle {
		animation: say 1.2s ease-in-out infinite both;
	}

	@keyframes say {
		0%,
		60%,
		100% {
			opacity: 0.3;
			transform: translateY(6px);
		}
		25% {
			opacity: 1;
			transform: translateY(-10px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		circle {
			animation-name: say-calmly;
			animation-duration: 2.4s;
		}
	}

	@keyframes say-calmly {
		0%,
		60%,
		100% {
			opacity: 0.3;
		}
		25% {
			opacity: 1;
		}
	}
</style>
