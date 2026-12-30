import { editorState, historyManager } from '$lib';
import type { Pulled } from '$lib/sfx/handles';
import type { MangaBubble, Point, SfxStyle } from '$lib/stores/EditorTypes';
import type { PageSnapshot } from '$lib/stores/History.svelte';

const STARTS_AT = 3; // screen pixels, so that a click alone changes nothing

export interface SfxDrag {
	bubble: MangaBubble;
	/** Where on the page the pointer is. */
	placeOf: (e: PointerEvent) => Point;
	/** What the pull makes of the style from before it. */
	pull: (style: SfxStyle, by: Point) => Pulled;
	/** Told when the shape starts and stops changing. */
	onshaping: (isShaping: boolean) => void;
}

/** Changes a sound effect until the pointer is let go. The whole drag is one undo step. */
export function dragSfx(e: PointerEvent, { bubble, placeOf, pull, onshaping }: SfxDrag) {
	if (e.button !== 0) return;
	e.preventDefault();
	e.stopPropagation();
	const handle = e.currentTarget as SVGElement;
	const pageId = editorState.activePageId!;
	const first = $state.snapshot(bubble.typeset!);
	const from = placeOf(e);
	let before: PageSnapshot | null = null;

	const move = (now: PointerEvent) => {
		if (!before) {
			if (Math.hypot(now.clientX - e.clientX, now.clientY - e.clientY) < STARTS_AT) return;
			before = historyManager.captureSnapshot(pageId);
			onshaping(true);
		}
		const at = placeOf(now);
		const pulled = pull(first.sfx!, { x: at.x - from.x, y: at.y - from.y });
		const typeset = bubble.typeset!;
		Object.assign(typeset.sfx!, pulled.style);
		typeset.offsetX = (first.offsetX ?? 0) + pulled.move.x;
		typeset.offsetY = (first.offsetY ?? 0) + pulled.move.y;
	};
	const end = () => {
		handle.removeEventListener('pointermove', move);
		if (!before) return;
		onshaping(false);
		historyManager.recordSnapshotChange(pageId, before);
		editorState.saveTypesetting();
	};
	handle.setPointerCapture(e.pointerId);
	handle.addEventListener('pointermove', move);
	handle.addEventListener('lostpointercapture', end, { once: true });
}
