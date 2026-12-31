<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';
	import { handleOf, scrolledAt, type Handle } from './scrollbar';

	/** Everything else goes to the part that scrolls. */
	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** Its place, border and height. */
		class?: string;
		/** Padding and layout of what is in it. */
		contentClass?: string;
		/** The part that scrolls. */
		ref?: HTMLDivElement;
		/** The size of what is in sight. */
		width?: number;
		height?: number;
		children: Snippet;
	}

	let {
		class: className = '',
		contentClass = '',
		ref = $bindable(),
		width = $bindable(0),
		height = $bindable(0),
		children,
		...rest
	}: Props = $props();

	type Axis = 'x' | 'y';

	const GAP = 3; // between a bar and the edges
	const CORNER = 10; // left free where two bars would meet

	let all = $state({ width: 0, height: 0 });
	let scrolled = $state({ left: 0, top: 0 });
	/** The bar being pulled, and where on its handle it is held. */
	let held = $state<{ axis: Axis; grip: number } | null>(null);

	let corner = $derived(all.width - width > 1 && all.height - height > 1 ? CORNER : 0);
	let bars = $derived({
		x: { length: width - 2 * GAP - corner, inSight: width, all: all.width, at: scrolled.left },
		y: { length: height - 2 * GAP - corner, inSight: height, all: all.height, at: scrolled.top }
	});
	let handles = $derived<Record<Axis, Handle | null>>({ x: handle('x'), y: handle('y') });

	function handle(axis: Axis) {
		const bar = bars[axis];
		return handleOf(bar.length, bar.inSight, bar.all, bar.at);
	}

	function follow() {
		if (ref) scrolled = { left: ref.scrollLeft, top: ref.scrollTop };
	}

	$effect(() => {
		const view = ref;
		if (!view) return;
		const sizes = new ResizeObserver(() => {
			width = view.clientWidth;
			height = view.clientHeight;
			all = { width: view.scrollWidth, height: view.scrollHeight };
			follow();
		});
		// Its own size stays when its content grows, so that is watched too
		const watch = () => {
			sizes.disconnect();
			for (const element of [view, ...view.children]) sizes.observe(element);
		};
		const content = new MutationObserver(watch);
		content.observe(view, { childList: true });
		watch();
		return () => {
			sizes.disconnect();
			content.disconnect();
		};
	});

	function along(e: PointerEvent & { currentTarget: HTMLElement }, axis: Axis) {
		const box = e.currentTarget.getBoundingClientRect();
		return axis === 'x' ? e.clientX - box.left : e.clientY - box.top;
	}

	function hold(e: PointerEvent & { currentTarget: HTMLElement }, axis: Axis) {
		const handle = handles[axis];
		if (e.button !== 0 || !handle) return;
		const grip = along(e, axis) - handle.at;
		// Pressed beside the handle, its middle comes to the pointer
		held = { axis, grip: grip >= 0 && grip <= handle.length ? grip : handle.length / 2 };
		e.currentTarget.setPointerCapture(e.pointerId);
		pull(e);
	}

	function pull(e: PointerEvent & { currentTarget: HTMLElement }) {
		const handle = held && handles[held.axis];
		if (!held || !handle || !ref) return;
		const { length, inSight, all } = bars[held.axis];
		const to = scrolledAt(along(e, held.axis) - held.grip, handle, length, inSight, all);
		if (held.axis === 'x') ref.scrollLeft = to;
		else ref.scrollTop = to;
	}
</script>

{#snippet bar(axis: Axis)}
	{@const handle = handles[axis]}
	{#if handle}
		{@const side = axis === 'x' ? 'width' : 'height'}
		<!-- For the mouse only: the keyboard and screen readers scroll the content itself. -->
		<div
			aria-hidden="true"
			class="bar {axis}"
			class:held={held?.axis === axis}
			style="{side}: {bars[axis].length}px; --gap: {GAP}px"
			onpointerdown={(e) => hold(e, axis)}
			onpointermove={pull}
			onpointerup={() => (held = null)}
			onpointercancel={() => (held = null)}
			onmousedown={(e) => e.preventDefault()}
			onwheel={(e) => ref?.scrollBy(e.deltaX, e.deltaY)}
		>
			<div
				class="handle"
				style="{side}: {handle.length}px; transform: translate{axis.toUpperCase()}({handle.at}px)"
			></div>
		</div>
	{/if}
{/snippet}

<div class={cn('area relative flex min-h-0 flex-col overflow-hidden', className)}>
	<div
		{...rest}
		bind:this={ref}
		onscroll={follow}
		class={cn(
			'isolate min-h-0 flex-auto overflow-auto [scrollbar-width:none] focus-visible:-outline-offset-2 [&::-webkit-scrollbar]:hidden',
			contentClass
		)}
	>
		{@render children()}
	</div>
	{@render bar('y')}
	{@render bar('x')}
</div>

<style>
	/* Wider than it looks, so that it is easy to hit. */
	.bar {
		position: absolute;
		touch-action: none;
		user-select: none;
	}
	.y {
		top: var(--gap);
		right: 0;
		width: 12px;
	}
	.x {
		bottom: 0;
		left: var(--gap);
		height: 12px;
	}

	/* Quiet until the pointer comes near. */
	.handle {
		position: absolute;
		border-radius: 99px;
		background: var(--color-faint);
		opacity: 0.35;
		transition:
			opacity 200ms,
			width 150ms,
			height 150ms,
			background-color 150ms;
	}
	.y > .handle {
		right: var(--gap);
		width: 4px;
	}
	.x > .handle {
		bottom: var(--gap);
		height: 4px;
	}
	.area:hover > .bar > .handle {
		opacity: 0.55;
	}
	.area > .bar:hover > .handle,
	.area > .held > .handle {
		opacity: 0.9;
	}
	.y:hover > .handle,
	.y.held > .handle {
		width: 7px;
	}
	.x:hover > .handle,
	.x.held > .handle {
		height: 7px;
	}
	.held > .handle {
		background: var(--color-accent-ink);
	}

	@media (prefers-reduced-motion: reduce) {
		.handle {
			transition: none;
		}
	}
	@media (forced-colors: active) {
		.handle {
			background: ButtonText;
		}
	}
</style>
