<!-- A handle of some lettering on the page. It stays as large on the screen at every zoom. -->
<script lang="ts">
	import type { Point } from '$lib/stores/EditorTypes';

	interface Props {
		at: Point;
		/** Page pixels in one pixel of the screen. */
		pixel: number;
		shape: keyof typeof SHAPES;
		/** What dragging it does. */
		title: string;
		/** Radians, clockwise, that the whole frame is turned by. */
		angle?: number;
		/** Which way it is dragged, in radians, for the arrows of the pointer. */
		way?: number;
		onpointerdown: (e: PointerEvent) => void;
	}

	let { at, pixel, shape, title, angle = 0, way, onpointerdown }: Props = $props();

	const SHAPES = {
		square: 'M-5-5H5V5H-5Z',
		circle: 'M-6 0A6 6 0 1 1 6 0A6 6 0 1 1-6 0Z',
		diamond: 'M0-7.5L7.5 0L0 7.5L-7.5 0Z',
		arrows: 'M0-10L6-3H2.5V3H6L0 10L-6 3H-2.5V-3H-6Z'
	};
	const CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

	let cursor = $derived(
		way === undefined ? 'grab' : CURSORS[(((Math.round((4 * way) / Math.PI) % 4) + 4) % 4)]
	);
</script>

<!-- The sliders in the sidebar do the same for the keyboard. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<g
	transform="translate({at.x} {at.y}) rotate({(angle * 180) / Math.PI}) scale({pixel})"
	class="group pointer-events-auto touch-none"
	style="cursor: {cursor}"
	data-handle={title}
	onpointerdown={onpointerdown}
>
	<title>{title}</title>
	<circle r="12" fill="transparent"></circle>
	<path
		d={SHAPES[shape]}
		stroke-width="2"
		stroke-linejoin="round"
		class="fill-white stroke-indigo-500 group-hover:fill-indigo-200"
	></path>
</g>
