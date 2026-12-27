/** Characters on the pages of a series: saying who the people that were found are. */
import {
	apiCutFace,
	apiPicturesOf,
	apiSayWho,
	type FacePlace,
	type PersonOnPage,
	type UnknownPerson
} from '$lib/stores/EditorApi';
import { seriesState } from '$lib/stores/Series.svelte';
import { addCharacter, nameOf, type Story } from './story';

/** For someone who doesn't matter, like a passer-by. */
export const NOBODY = 'nobody';
export const NEW = 'new';

/** What the user says about a group: an id, NOBODY, NEW, `row 2` for the new one there, or ''. */
export interface Answer {
	who: string;
	/** For a new character. It can still be empty. */
	name: string;
}

/** The new characters in other groups that a group can be, by what to answer for it. */
export const newOnes = (answers: Answer[], i: number) =>
	answers.flatMap(({ who, name }, other) =>
		other !== i && who === NEW && name.trim() ? [{ who: `row ${other}`, name: name.trim() }] : []
	);

/** Adds the new characters and faces to the story. Returns who each group is, '' if not known. */
export function applyAnswers(story: Story, answers: Answer[], faces: (string | null)[]): string[] {
	const ids = answers.map(({ who, name }, i) => {
		if (who !== NEW) return who;
		return addCharacter(story, { en: name.trim(), face: faces[i] }).id;
	});
	return answers.map(({ who }, i) => {
		const other = who.startsWith('row ') ? Number(who.slice(4)) : i;
		// The other group may no longer be a new character
		const id = other === i || answers[other].who === NEW ? ids[other] : '';
		const known = story.characters.find((c) => c.id === id);
		if (known) known.face ??= faces[i];
		return known || id === NOBODY ? id : '';
	});
}

/** Which groups need a face: for new characters and those that have none yet. */
export const needsFace = (story: Story, { who }: Answer) =>
	who === NEW || story.characters.some((c) => c.id === who && !c.face);

export async function saveAnswers(groups: UnknownPerson[], answers: Answer[]) {
	const [id, story] = [seriesState.id!, seriesState.story!];
	const faces = await Promise.all(
		groups.map((g, i) => (needsFace(story, answers[i]) ? cutFace(id, g.face) : null))
	);
	const who = seriesState.edit(`find ${Date.now()}`, (s) => applyAnswers(s, answers, faces));
	await save();
	for (const [i, group] of groups.entries()) {
		if (who[i]) await apiSayWho(id, group.people, who[i]);
	}
}

/** Moves pictures to someone else, who can be NOBODY or NEW. Returns the id of a new character. */
export async function movePictures(people: PersonOnPage[], who: string): Promise<string | null> {
	const [id, step] = [seriesState.id!, `move ${Date.now()}`];
	const added = who === NEW ? seriesState.edit(step, (s) => addCharacter(s).id) : null;
	await save();
	await apiSayWho(id, people, added ?? who);
	if (who !== NOBODY) await giveFace(added ?? who, step);
	return added;
}

/** Gives a character without a face the best one from their pictures. */
async function giveFace(who: string, step: string) {
	const find = () => seriesState.story?.characters.find((c) => c.id === who);
	if (!find() || find()!.face) return;
	const { face } = await apiPicturesOf(seriesState.id!, who);
	const picture = face && (await cutFace(seriesState.id!, face));
	if (picture && find()) seriesState.edit(step, () => (find()!.face ??= picture));
}

/** The server only knows the characters that are saved. */
async function save() {
	await seriesState.flush();
	if (seriesState.saving !== 'saved') throw new Error('The series could not be saved.');
}

/** A missing face is no reason to stop: the user can choose one later. */
const cutFace = (seriesId: string, place: FacePlace) =>
	apiCutFace(seriesId, place).catch((err) => {
		console.error('Failed to cut a face:', err);
		return null;
	});

/** Characters to choose from, by name. Those without one can't be told apart in a list. */
export const choices = (story: Story, except?: string) =>
	story.characters
		.filter((c) => c.id !== except)
		.map((c, i) => ({ id: c.id, name: c.en || c.ja ? nameOf(c) : `No name yet (${i + 1})` }));
