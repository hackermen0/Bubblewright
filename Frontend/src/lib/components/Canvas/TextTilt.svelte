<!-- The handle above a bubble's text that turns it. -->
<script lang="ts">
	import { turnAround, type Lettering } from '$lib/export/textLayout';
	import { turnedBy } from '$lib/sfx/handles';
	import type { MangaBubble, Point } from '$lib/stores/EditorTypes';
	import { dragTypeset, type TypesetDrag } from './dragTypeset.svelte';
	import Handle from './Handle.svelte';

	interface Props extends Pick<TypesetDrag, 'placeOf'> {
		bubble: MangaBubble;
		lettering: Lettering;
		/** Page pixels in one pixel of the screen. */
		pixel: number;
	}

	let { bubble, lettering, pixel, placeOf }: Props = $props();

	const STEM = 22; // screen pixels
	const NEARLY_LEVEL = 2; // degrees, within which it becomes level

	let stem = $derived.by(() => {
		const { box, turn } = lettering;
		const [x, bottom] = [box.x + box.width / 2, box.y];
		const top = bottom - STEM * pixel;
		return { middle: turn, from: turnAround({ x, y: bottom }, turn), to: turnAround({ x, y: top }, turn) };
	});

	function drag(e: PointerEvent) {
		const { x, y } = stem.middle;
		const start = placeOf(e);
		const from: Point = { x: start.x - x, y: start.y - y };
		dragTypeset(e, {
			bubble,
			placeOf,
			change: (style, by) => {
				const tilt = turnedBy(style.tilt ?? 0, from, { x: from.x + by.x, y: from.y + by.y });
				return { tilt: Math.abs(tilt) < NEARLY_LEVEL ? 0 : Math.round(tilt) };
			}
		});
	}
</script>

<g data-text-tilt>
	<line
		x1={stem.from.x}
		y1={stem.from.y}
		x2={stem.to.x}
		y2={stem.to.y}
		stroke-width={pixel}
		class="stroke-indigo-500"
	></line>
	<Handle at={stem.to} pixel={pixel} shape="circle" title="Drag to tilt the text" onpointerdown={drag} />
</g>
