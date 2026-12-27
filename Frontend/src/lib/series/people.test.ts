import { describe, expect, it } from 'vitest';
import { applyAnswers, choices, needsFace, NEW, newOnes, NOBODY, type Answer } from './people';
import { addCharacter, mergeCharacters, type Story } from './story';

const story = (): Story => ({
	honorifics: true,
	notes: '',
	characters: [],
	relationships: [],
	terms: [],
	jokes: [],
	declined: []
});
const answer = (who: string, name = ''): Answer => ({ who, name });

describe('saying who was found', () => {
	it('adds new characters, and gives a face only to those without one', () => {
		const s = story();
		const [ritsu, sana] = [
			addCharacter(s, { en: 'Ritsu' }),
			addCharacter(s, { en: 'Sana', face: 'face_00000001.jpg' })
		];
		const who = applyAnswers(
			s,
			[answer(ritsu.id), answer(sana.id), answer(NEW, ' Mio '), answer(NOBODY), answer('')],
			['face_0000000a.jpg', 'face_0000000b.jpg', 'face_0000000c.jpg', null, null]
		);
		expect(s.characters.map((c) => [c.en, c.face])).toEqual([
			['Ritsu', 'face_0000000a.jpg'],
			['Sana', 'face_00000001.jpg'],
			['Mio', 'face_0000000c.jpg']
		]);
		expect(who).toEqual([ritsu.id, sana.id, s.characters[2].id, NOBODY, '']);
	});

	it('lets two groups be the same new character', () => {
		const s = story();
		const answers = [answer('row 1'), answer(NEW, 'Mio'), answer(NEW)];
		expect(newOnes(answers, 0)).toEqual([{ who: 'row 1', name: 'Mio' }]);
		expect(newOnes(answers, 1)).toEqual([]);
		const who = applyAnswers(s, answers, [null, null, null]);
		expect(s.characters).toHaveLength(2);
		expect(who[0]).toBe(who[1]);
		expect(who[2]).not.toBe(who[1]);
	});

	it('forgets an answer that points at a group with another answer by now', () => {
		const s = story();
		expect(applyAnswers(s, [answer('row 1'), answer('')], [null, null])).toEqual(['', '']);
		expect(applyAnswers(s, [answer('row 1'), answer(NOBODY)], [null, null])).toEqual(['', NOBODY]);
	});

	it('only cuts faces that are needed', () => {
		const s = story();
		const plain = addCharacter(s, {});
		const pretty = addCharacter(s, { face: 'face_00000001.jpg' });
		expect([NEW, plain.id, pretty.id, NOBODY, ''].map((who) => needsFace(s, answer(who)))).toEqual([
			true,
			true,
			false,
			false,
			false
		]);
	});
});

it('remembers everyone who was merged into a character', () => {
	const s = story();
	const [a, b, c] = ['A', 'B', 'C'].map((en) => addCharacter(s, { en }));
	mergeCharacters(s, b.id, c.id);
	mergeCharacters(s, a.id, b.id);
	expect(s.characters[0].also).toEqual([b.id, c.id]);
});

it('tells characters without a name apart', () => {
	const s = story();
	const a = addCharacter(s, { ja: '律' });
	addCharacter(s, {});
	addCharacter(s, {});
	expect(choices(s, a.id).map((c) => c.name)).toEqual(['No name yet (1)', 'No name yet (2)']);
});
