import { describe, expect, it } from 'vitest';
import { handleOf, scrolledAt } from './scrollbar';

describe('the handle of a scrollbar', () => {
	it('is missing when everything is in sight', () => {
		expect(handleOf(100, 100, 100, 0)).toBeNull();
		expect(handleOf(100, 100, 101, 0)).toBeNull();
		expect(handleOf(0, 0, 500, 0)).toBeNull();
	});

	it('shows how much is in sight and where', () => {
		expect(handleOf(200, 200, 400, 0)).toEqual({ at: 0, length: 100 });
		expect(handleOf(200, 200, 400, 100)).toEqual({ at: 50, length: 100 });
		expect(handleOf(200, 200, 400, 200)).toEqual({ at: 100, length: 100 });
	});

	it('stays large enough to grab, and inside the bar', () => {
		expect(handleOf(200, 200, 100000, 99800)).toEqual({ at: 168, length: 32 });
		expect(handleOf(20, 20, 1000, 500)).toEqual({ at: 0, length: 20 });
		expect(handleOf(200, 200, 400, 260)?.at).toBe(100); // pulled past the end, as on a Mac
	});

	it('scrolls to where it is pulled', () => {
		const handle = handleOf(200, 200, 1000, 340)!;
		expect(scrolledAt(handle.at, handle, 200, 200, 1000)).toBeCloseTo(340);
		expect(scrolledAt(5, { at: 0, length: 20 }, 20, 20, 1000)).toBe(0);
	});
});

it('everything that scrolls uses ScrollArea', () => {
	const sources = import.meta.glob<string>('/src/**/*.svelte', {
		query: '?raw',
		import: 'default',
		eager: true
	});
	const others = Object.entries(sources)
		.filter(([, source]) => /overflow-([xy]-)?(auto|scroll)/.test(source))
		.map(([file]) => file);
	expect(others).toEqual(['/src/lib/components/ui/ScrollArea.svelte']);
});
