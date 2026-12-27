/** The shapes of panels: what is in them, and changes to them. */
import type { MangaPanel, Point } from '$lib/stores/EditorTypes';
import { getBBox } from '$lib/export/textLayout';

/** A bubble with less of itself than this in any panel is in none. */
const LEAST = 0.25;
const SAMPLES = 12;
/** Smallest side of a panel, in page pixels. Anything less was a slip of the hand. */
const SMALLEST = 12;

export function contains(points: Point[], { x, y }: Point): boolean {
	let inside = false;
	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length];
		if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
	});
	return inside;
}

/** The id of the panel with the largest part of this shape, or 0. */
export function panelHolding(shape: Point[], panels: MangaPanel[]): number {
	const box = getBBox(shape);
	const spots: Point[] = [];
	for (let i = 0; i < SAMPLES * SAMPLES; i++) {
		const spot = {
			x: box.x + (((i % SAMPLES) + 0.5) / SAMPLES) * box.width,
			y: box.y + ((Math.floor(i / SAMPLES) + 0.5) / SAMPLES) * box.height
		};
		if (contains(shape, spot)) spots.push(spot);
	}
	let best = { id: 0, count: LEAST * spots.length };
	for (const { id, points } of panels) {
		const count = spots.filter((spot) => contains(points, spot)).length;
		if (count > best.count) best = { id, count };
	}
	return best.id;
}

export const isPanelShape = (points: Point[]) => {
	const { width, height } = getBBox(points);
	return points.length >= 3 && width >= SMALLEST && height >= SMALLEST;
};

/** Whether a drawn line reaches across a panel, give or take a little at its ends. */
export function crosses(points: Point[], from: Point, to: Point): boolean {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	if (length < SMALLEST) return false;
	const box = getBBox(points);
	const beyond = (box.width + box.height) / length;
	let [inside, drawn] = [0, 0];
	for (let t = -beyond; t <= 1 + beyond; t += (1 + 2 * beyond) / 400) {
		const spot = { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) };
		if (!contains(points, spot)) continue;
		inside++;
		if (t >= 0 && t <= 1) drawn++;
	}
	return inside > 0 && drawn / inside > 0.6;
}

/** The two parts of a panel on either side of the line through these points, or null. */
export function cutPanel(points: Point[], from: Point, to: Point): [Point[], Point[]] | null {
	const side = (p: Point) => (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x);
	const part = (sign: number) =>
		points.flatMap((a, i) => {
			const b = points[(i + 1) % points.length];
			const [here, there] = [side(a) * sign, side(b) * sign];
			const kept = here >= 0 ? [{ ...a }] : [];
			if (here * there < 0) {
				const share = here / (here - there);
				kept.push({ x: a.x + share * (b.x - a.x), y: a.y + share * (b.y - a.y) });
			}
			return kept;
		});
	const [first, second] = [part(1), part(-1)];
	if (!isPanelShape(first) || !isPanelShape(second)) return null;
	return isReadFirst(first, second) ? [first, second] : [second, first];
}

/** Whether a panel comes before another: it is higher up, or as high and further right. */
export function isReadFirst(a: Point[], b: Point[]): boolean {
	const [one, two] = [getBBox(a), getBBox(b)];
	const shared = Math.min(one.y + one.height, two.y + two.height) - Math.max(one.y, two.y);
	if (shared > 0.5 * Math.min(one.height, two.height)) {
		return one.x + one.width / 2 > two.x + two.width / 2;
	}
	return one.y + one.height / 2 < two.y + two.height / 2;
}

/** Adds a panel where it is read, and returns its id. */
export function insertPanel(panels: MangaPanel[], points: Point[]): number {
	const id = Math.max(0, ...panels.map((p) => p.id)) + 1;
	const next = panels.findIndex((other) => isReadFirst(points, other.points));
	panels.splice(next < 0 ? panels.length : next, 0, { id, points });
	return id;
}
