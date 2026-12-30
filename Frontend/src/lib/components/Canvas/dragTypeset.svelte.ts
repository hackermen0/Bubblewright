import { editorState, historyManager } from '$lib';
import type { Pulled } from '$lib/sfx/handles';
import type { MangaBubble, Point, TypesetStyle } from '$lib/stores/EditorTypes';
import type { PageSnapshot } from '$lib/stores/History.svelte';

const STARTS_AT = 3; // screen pixels, so that a click alone changes nothing

export interface TypesetDrag {
	bubble: MangaBubble;
	/** Where on the page the pointer is. */
	placeOf: (e: PointerEvent) => Point;
	/** What moving the pointer this far changes about the style from before it. */
	change: (style: TypesetStyle, by: Point) => Partial<TypesetStyle>;
	/** Told when the lettering starts and stops changing. */
	onshaping?: (isShaping: boolean) => void;
}

/** Changes the lettering of a bubble until the pointer is let go. The whole drag is one undo step. */
export function dragTypeset(e: PointerEvent, { bubble, placeOf, change, onshaping }: TypesetDrag) {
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
			onshaping?.(true);
		}
		const at = placeOf(now);
		Object.assign(bubble.typeset!, change(first, { x: at.x - from.x, y: at.y - from.y }));
	};
	const end = () => {
		handle.removeEventListener('pointermove', move);
		if (!before) return;
		onshaping?.(false);
		historyManager.recordSnapshotChange(pageId, before);
		editorState.saveTypesetting();
	};
	handle.setPointerCapture(e.pointerId);
	handle.addEventListener('pointermove', move);
	handle.addEventListener('lostpointercapture', end, { once: true });
}

/** A pulled sound effect, moved so that its other side stays. */
export const withPull = (style: TypesetStyle, { style: sfx, move }: Pulled): Partial<TypesetStyle> => ({
	sfx: { ...style.sfx!, ...sfx },
	offsetX: (style.offsetX ?? 0) + move.x,
	offsetY: (style.offsetY ?? 0) + move.y
});
