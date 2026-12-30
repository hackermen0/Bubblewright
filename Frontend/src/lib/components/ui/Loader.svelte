<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { cn } from '$lib/utils';

	interface Props {
		class?: string;
		/** What is going on, for screen readers. Only needed where no text next to it says so. */
		label?: string;
	}

	let { class: className = '', label }: Props = $props();
</script>

<!-- A turning circle in the colour of the theme, unless the button that it is on has its own: see
--loader in Button.svelte. -->
<LoaderCircle
	data-loader
	class={cn(
		'size-4 shrink-0 animate-spin text-[var(--loader,var(--color-accent-ink))] motion-reduce:[animation-duration:3s]',
		className
	)}
	role={label ? 'status' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : true}
/>
