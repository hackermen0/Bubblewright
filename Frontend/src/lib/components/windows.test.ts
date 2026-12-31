import { expect, it } from 'vitest';

const SOURCES = import.meta.glob<string>('./**/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true
});

const windows = Object.entries(SOURCES).filter(([, source]) =>
	/Dialog\.Content|role="dialog"/.test(source)
);

it('windows never grow past the shared limit, and scroll instead', () => {
	expect(windows.length).toBeGreaterThan(0);
	for (const [file, source] of windows) {
		expect(source, file).toMatch(/\bmax-h-window\b/);
	}
});
