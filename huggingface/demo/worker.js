// Runs the models away from the page, so that the page stays usable meanwhile.

import { findBubbles } from './bubbles.js';
import { lettersOf, readWithCharSpot } from './charspot.js';
import { covered, findLetters, painted } from './letters.js';
import { readWithMangaOcr } from './mangaocr.js';
import { VOCABULARIES, download, openModel, startRuntime } from './models.js';
import { boxAround, cutOut } from './picture.js';

const MARKED = [255, 98, 0];
const PADDING = 5; // around a bubble, for reading
const started = startRuntime(new URL(self.location.href).searchParams.get('gpu') !== 'off');
let page;

const open = async (name) => {
	await started;
	return openModel(name, (loaded) => postMessage({ model: name, loaded }));
};

const tasks = {
	graphics: () => started,

	open: ({ picture }) => {
		const canvas = new OffscreenCanvas(picture.width, picture.height);
		const context = canvas.getContext('2d', { willReadFrequently: true });
		context.fillStyle = '#fff'; // behind see-through pictures
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(picture, 0, 0);
		const { width, height } = canvas;
		page = { canvas, width, height, data: context.getImageData(0, 0, width, height).data };
	},

	bubbles: async () => findBubbles(await open('bubbles'), page),

	letters: async ({ points, isEffect }) => {
		const found = await findLetters(await open('letters'), page, points);
		const { left, top } = found;
		return {
			left,
			top,
			marked: painted(found, MARKED),
			covered: isEffect ? null : covered(found, points, page.height)
		};
	},

	text: async ({ points, isEffect, reader }) => {
		const shape = isEffect ? null : points;
		const box = boxAround(points);
		const left = Math.max(0, Math.floor(box.left) - (shape ? PADDING : 0));
		const top = Math.max(0, Math.floor(box.top) - (shape ? PADDING : 0));
		const right = Math.min(page.width, Math.floor(box.right) + (shape ? PADDING : 0));
		const bottom = Math.min(page.height, Math.floor(box.bottom) + (shape ? PADDING : 0));
		const [width, height] = [right - left, bottom - top];
		const data = cutOut(page.canvas, left, top, width, height, shape);
		return READERS[reader]({ data, left, top, width, height }, shape);
	}
};

const READERS = {
	charspot: async (picture, shape) => {
		const [model, vocabulary] = await Promise.all([
			open('charspot'),
			download(VOCABULARIES.charspot)
		]);
		const letters = lettersOf(await vocabulary.text());
		return readWithCharSpot({ model, letters }, picture, shape, page.height);
	},
	mangaocr: async (picture) => {
		const [looker, writer, vocabulary] = await Promise.all([
			open('looker'),
			open('writer'),
			download(VOCABULARIES.mangaocr)
		]);
		const letters = (await vocabulary.text()).split('\n');
		return readWithMangaOcr({ looker, writer, letters }, picture);
	}
};

// One at a time: ONNX Runtime can't run two models at once.
let queue = Promise.resolve();
addEventListener('message', ({ data: { id, task, ...input } }) => {
	queue = queue.then(async () => {
		try {
			postMessage({ id, result: await tasks[task](input) });
		} catch (error) {
			postMessage({ id, error: String(error?.message ?? error) });
		}
	});
});
