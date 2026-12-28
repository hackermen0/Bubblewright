import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ask, questions } from './Question.svelte';
import { save } from './saving';
import { timeFor, toasts } from './Toasts.svelte';

beforeEach(() => {
	toasts.list = [];
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
const texts = () => toasts.list.map((t) => t.text);

describe('toasts', () => {
	it('show the newest first, and not more than four', () => {
		for (const text of ['a', 'b', 'c', 'd', 'e']) toasts.info(text);
		expect(texts()).toEqual(['e', 'd', 'c', 'b']);
	});

	it('keep errors when there is no room for all', () => {
		toasts.error('not saved');
		for (const text of ['a', 'b', 'c', 'd']) toasts.info(text);
		expect(texts()).toEqual(['d', 'c', 'b', 'not saved']);
	});

	it('are not repeated while they are open', () => {
		toasts.error('It failed.');
		toasts.error('It failed.');
		expect(toasts.list).toHaveLength(1);
		expect(toasts.list[0].times).toBe(2);
	});

	it('replace each other if they are about the same thing', () => {
		toasts.info('Half done', { id: 'work' });
		toasts.success('Done', { id: 'work' });
		expect(texts()).toEqual(['Done']);
		toasts.close('work');
		expect(texts()).toEqual([]);
	});

	it('stay long enough to read, and until they are closed if something failed', () => {
		expect(timeFor({ kind: 'error', text: 'x' })).toBeNull();
		expect(timeFor({ kind: 'info', text: 'x' })).toBe(5000);
		expect(timeFor({ kind: 'info', text: 'x'.repeat(200) })).toBe(15000);
	});
});

describe('save', () => {
	it('tells once that things are not saved, and can save all of them again', async () => {
		let isDown = true;
		const saved: string[] = [];
		const send = (what: string) => async () => {
			if (isDown) throw new Error('no server');
			saved.push(what);
		};
		await save('one', send('one'));
		await save('two', send('two'));
		expect(toasts.list).toHaveLength(1);

		isDown = false;
		toasts.list[0].action!.run();
		await vi.waitFor(() => expect(saved).toEqual(['one', 'two']));
		expect(toasts.list).toHaveLength(0);
	});

	it('takes the message away only when nothing is left to save', async () => {
		const fail = () => Promise.reject(new Error('no server'));
		await save('one', fail);
		await save('two', fail);
		await save('one', async () => {});
		expect(toasts.list).toHaveLength(1);
		await save('two', async () => {});
		expect(toasts.list).toHaveLength(0);
	});
});

describe('ask', () => {
	const question = { title: 'Sure?', text: '', action: 'Go on' };

	it('gives the answer, and closes', async () => {
		const answer = ask(question);
		expect(questions.open).toEqual(question);
		questions.answer(true);
		expect(await answer).toBe(true);
		expect(questions.open).toBeNull();
	});

	it('takes a question that another one replaces as a no', async () => {
		const first = ask(question);
		const second = ask(question);
		expect(await first).toBe(false);
		questions.answer(true);
		expect(await second).toBe(true);
	});
});
