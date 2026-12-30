<!-- The frame and handles that shape a whole sound effect on the page. -->
<script lang="ts">
	import { frameOf, pullCorner, pullEnd, pullMiddle, pullTip, type Pulled } from '$lib/sfx/handles';
	import { placeSfx, type PlacedSfx } from '$lib/sfx/renderSfx';
	import type { MangaBubble, Point, SfxStyle } from '$lib/stores/EditorTypes';
	import { dragTypeset, withPull, type TypesetDrag } from './dragTypeset.svelte';
	import Handle from './Handle.svelte';

	interface Props extends Pick<TypesetDrag, 'placeOf' | 'onshaping'> {
		bubble: MangaBubble;
		sfx: PlacedSfx;
		/** Page pixels in one pixel of the screen. */
		pixel: number;
	}

	let { bubble, sfx, pixel, placeOf, onshaping }: Props = $props();

	const ROOM = 10; // screen pixels around the letters
	const LEAST = 56; // and a frame is at least this wide and high, for room between its handles
	const BESIDE = 24; // from the frame to the handle that is outside it

	const far = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
	/** Which way it is from one point to the other. */
	const way = (a: Point, b: Point): Point => {
		const length = far(a, b) || 1;
		return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
	};
	const beyond = (from: Point, { x, y }: Point, distance: number): Point => ({
		x: from.x + x * distance,
		y: from.y + y * distance
	});

	let frame = $derived.by(() => {
		const { letters, angle, start, middle, end, tip } = sfx;
		const tight = frameOf(letters, angle);
		const least = Math.min(far(tight[0], tight[1]), far(tight[1], tight[2]));
		const room = Math.max(ROOM * pixel, (LEAST * pixel - least) / 2);
		const along = way(start, end);
		const up = way(end, tip);
		const reach = far(end, tip) / (1 + (bubble.typeset!.sfx!.grow ?? 0));
		return {
			corners: frameOf(letters, angle, room),
			along: Math.atan2(along.y, along.x),
			up: Math.atan2(up.y, up.x),
			start: beyond(start, along, -room),
			end: beyond(end, along, room),
			middle: beyond(middle, up, reach + room),
			tip: beyond(tip, along, room + BESIDE * pixel)
		};
	});

	type Pull = (style: SfxStyle, place: (style: SfxStyle) => PlacedSfx | null, by: Point) => Pulled;

	const drag = (pull: Pull) => (e: PointerEvent) =>
		dragTypeset(e, {
			bubble,
			placeOf,
			onshaping,
			change: (style, by) =>
				withPull(
					style,
					pull(style.sfx!, (changed) => placeSfx(bubble, changed), by)
				)
		});
</script>

<g
	transform="translate({bubble.typeset?.offsetX ?? 0} {bubble.typeset?.offsetY ?? 0})"
	data-sfx-handles
>
	<polygon
		points={frame.corners.map((p) => `${p.x},${p.y}`).join(' ')}
		fill="none"
		stroke-width={pixel}
		stroke-dasharray="{4 * pixel}"
		class="stroke-indigo-500"
	></polygon>
	<line
		x1={frame.end.x}
		y1={frame.end.y}
		x2={frame.tip.x}
		y2={frame.tip.y}
		stroke-width={pixel}
		class="stroke-indigo-500"
	></line>
	{#each frame.corners as corner, i}
		<Handle
			at={corner}
			pixel={pixel}
			shape="square"
			angle={sfx.angle}
			way={sfx.angle + (i % 2 ? -1 : 1) * (Math.PI / 4)}
			title="Drag to resize"
			onpointerdown={drag((style, place, by) => pullCorner(style, place, i, by))}
		/>
	{/each}
	{#each ['start', 'end'] as const as end}
		<Handle
			at={frame[end]}
			pixel={pixel}
			shape="circle"
			title="Drag to turn and stretch"
			onpointerdown={drag((style, place, by) => pullEnd(style, place, end, by))}
		/>
	{/each}
	<Handle
		at={frame.middle}
		pixel={pixel}
		shape="diamond"
		angle={frame.along}
		way={frame.up}
		title="Drag to bend"
		onpointerdown={drag(pullMiddle)}
	/>
	<Handle
		at={frame.tip}
		pixel={pixel}
		shape="arrows"
		angle={frame.along}
		way={frame.up}
		title="Drag to make this end larger or smaller"
		onpointerdown={drag(pullTip)}
	/>
</g>
