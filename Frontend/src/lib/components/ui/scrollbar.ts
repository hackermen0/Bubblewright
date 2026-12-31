/** Long enough to grab, however much there is to scroll. */
const SHORTEST = 32;

export interface Handle {
	/** Pixels from the start of the bar. */
	at: number;
	length: number;
}

/** The handle of a bar, or `null` when everything is in sight. */
export function handleOf(
	bar: number,
	inSight: number,
	all: number,
	scrolled: number
): Handle | null {
	const hidden = all - inSight;
	// Browsers round sizes, so one pixel too much is nothing to scroll
	if (hidden <= 1 || bar <= 0) return null;
	const length = Math.min(bar, Math.max(SHORTEST, (bar * inSight) / all));
	return { at: (bar - length) * Math.min(1, Math.max(0, scrolled / hidden)), length };
}

/** How far the content is scrolled when the handle is pulled to a place. */
export function scrolledAt(
	at: number,
	{ length }: Handle,
	bar: number,
	inSight: number,
	all: number
): number {
	return bar > length ? (at / (bar - length)) * (all - inSight) : 0;
}
