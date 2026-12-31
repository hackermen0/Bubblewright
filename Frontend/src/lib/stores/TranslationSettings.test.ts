import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiEndTranslationWait, apiRunTranslation } from './EditorApi';
import {
	forHowMuch,
	money,
	pageCost,
	readyTranslators,
	type TranslationModel,
	type TranslationSettings
} from './TranslationSettings';

describe('pageCost', () => {
	const helium = { input_price: 1.5, output_price: 7.5, thinking: 'minimal' } as TranslationModel;

	it('depends on the page image and the half-price setting', () => {
		expect(pageCost(helium, false, false)).toBe('0.10¢');
		expect(pageCost(helium, true, false)).toBe('0.27¢');
		expect(parseFloat(pageCost(helium, true, true))).toBeCloseTo(0.135, 1);
	});

	it('counts the thinking some models cannot skip', () => {
		const thinker = { ...helium, thinking: 'low' };
		expect(parseFloat(pageCost(thinker, true, false))).toBeGreaterThan(0.6);
	});
});

it('shows small amounts in cents', () => {
	expect(money(0.0013)).toBe('0.13¢');
	expect(money(1.2)).toBe('$1.20');
});

it('says what something costs, if that is known', () => {
	expect(forHowMuch(null, false, 2)).toBe('');
	expect(forHowMuch(0, false, 2)).toBe(', for free');
	expect(forHowMuch(0.0014, true, 2)).toBe(', for about 0.14¢ on a paid key at half price');
});

describe('readyTranslators', () => {
	const settings = {
		translators: ['gemini', 'local'],
		saved_key: null,
		env_key: null,
		send_image: true,
		local: { address: '', model: '', name: '', send_image: false },
		built_in: { model: '', file: '', name: '', send_image: true, sees_page: true, is_ready: false }
	} as unknown as TranslationSettings;
	const saved_key = { ending: '1a2b' };
	const local = { address: 'http://localhost:1234', model: 'a/b', name: 'b', send_image: false };
	const names = (changed: Partial<TranslationSettings>) =>
		readyTranslators({ ...settings, ...changed }).map(({ name }) => name);

	it('leaves out those without a key or a model', () => {
		expect(names({})).toEqual([]);
		expect(names({ saved_key })).toEqual(['Gemini']);
		expect(names({ local })).toEqual(['b']);
		expect(names({ saved_key, local })).toEqual(['Gemini', 'b']);
	});

	it('includes the built-in one once its model is there', () => {
		const chosen = { model: 'a', file: '', name: 'A', send_image: true };
		const built_in = { ...chosen, sees_page: true, is_ready: true };
		expect(names({ built_in })).toEqual([]);
		const translators: TranslationSettings['translators'] = ['built_in'];
		expect(names({ built_in, translators })).toEqual(['A']);
		expect(names({ built_in: { ...built_in, is_ready: false }, translators })).toEqual([]);
	});

	it('leaves out those the user does not want', () => {
		expect(names({ saved_key, local, translators: ['local'] })).toEqual(['b']);
	});

	it('knows which of them get the page', () => {
		const seen = readyTranslators({ ...settings, saved_key, local });
		expect(seen.map(({ seesPage }) => seesPage)).toEqual([true, false]);
	});
});

describe('apiRunTranslation', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('waits for a slow translation without starting it twice', async () => {
		const working = { status: 'working', seconds: 25, half_price: true };
		const replies = [working, working, { status: 'success' }];
		const onWorking = vi.fn();
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
			Response.json(replies.shift())
		);
		vi.stubGlobal('fetch', fetch);

		expect(await apiRunTranslation('w', 'p', { bubble_id: 3 }, onWorking)).toEqual({
			status: 'success'
		});
		expect(onWorking.mock.calls).toEqual([[working], [working]]);
		expect(fetch.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual([
			'POST',
			'GET',
			'GET'
		]);
		expect(fetch.mock.calls[0][1]?.body).toBe('{"bubble_id":3}');
	});

	it('can be stopped, or finished at full price', async () => {
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({}));
		vi.stubGlobal('fetch', fetch);
		await apiEndTranslationWait('w', 'p', 'stop');
		await apiEndTranslationWait('w', 'p', 'full-price');
		expect(
			fetch.mock.calls.map(([url, init]) => `${init?.method} ${url.split('/page/')[1]}`)
		).toEqual(['DELETE p/translate', 'POST p/translate/full-price']);
	});
});
