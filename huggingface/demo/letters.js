// Marking lettering, the same way as Backend/inpainting/letter_model.py in Bubblewright.

import { KERNELS, boxAround, cutOut, median, outline, resize, toByte } from './picture.js';

const PAGE_HEIGHT = 1170; // of the pages it was trained on
const SIDE = 512;
const STEP = 32;
const REACH = 6; // pixels around a shape that count as inside it, on pages up to 1600 high
const FLAT = 40; // how far a colour may be from the paper's and still count as paper

/** The letters in and around a shape: 1 on letters, for a part of the page. */
export async function findLetters(model, page, shape) {
	const scale = PAGE_HEIGHT / page.height;
	const box = boxAround(shape);
	const across = extent(box.left, box.right, page.width, scale);
	const down = extent(box.top, box.bottom, page.height, scale);

	const crop = cutOut(page.canvas, across.start, down.start, across.length, down.length);
	const kernel = scale < 1 ? KERNELS.cvArea : KERNELS.cvCubic;
	const small = resize(crop, across.length, down.length, 4, across.size, down.size, kernel);
	const region = regionOf(shape, across, down);

	const count = across.size * down.size;
	const planes = new Float32Array(4 * count);
	for (let i = 0; i < count; i++) {
		planes[i] = toByte(small[i * 4 + 2]) / 255; // blue first
		planes[count + i] = toByte(small[i * 4 + 1]) / 255;
		planes[2 * count + i] = toByte(small[i * 4]) / 255;
		planes[3 * count + i] = region[i];
	}
	const { logits } = await model.run({
		planes: model.tensor(planes, [1, 4, down.size, across.size])
	});
	const large = resize(
		logits.data,
		across.size,
		down.size,
		1,
		across.length,
		down.length,
		KERNELS.cvLinear
	);
	const letters = Uint8Array.from(large, (value) => (value > 0 ? 1 : 0));
	const found = {
		left: across.start,
		top: down.start,
		width: across.length,
		height: down.length,
		letters,
		crop
	};
	leaveOutNeighbours(found, shape, REACH * Math.max(1, Math.max(page.width, page.height) / 1600));
	return found;
}

/** Leaves out what lies mostly outside the shape, such as the letters of the next bubble. */
function leaveOutNeighbours({ left, top, width, height, letters }, shape, reach) {
	const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
	context.translate(-left, -top);
	context.lineWidth = 2 * reach;
	context.lineJoin = 'round';
	context.fill(outline(shape));
	context.stroke(outline(shape));
	const near = context.getImageData(0, 0, width, height).data;

	const isSeen = new Uint8Array(letters.length);
	letters.forEach((letter, start) => {
		if (!letter || isSeen[start]) return;
		const joined = [start];
		isSeen[start] = 1;
		let inside = 0;
		for (let n = 0; n < joined.length; n++) {
			const at = joined[n];
			if (near[at * 4 + 3] > 127) inside++;
			const x = at % width;
			for (const row of [at - width, at, at + width]) {
				for (let i = row - (x > 0); i <= row + (x < width - 1); i++) {
					if (!letters[i] || isSeen[i]) continue;
					isSeen[i] = 1;
					joined.push(i);
				}
			}
		}
		if (inside < joined.length / 2) for (const at of joined) letters[at] = 0;
	});
}

/** Where the model looks along one side of the page: in page pixels, and in its own. */
function extent(low, high, limit, scale) {
	const size = Math.max(SIDE, (Math.ceil(((high - low) * scale) / STEP) + 2) * STEP);
	const length = Math.round(size / scale);
	const start = Math.max(0, Math.min(Math.floor((low + high - length) / 2), limit - length));
	return { size, length, start };
}

function regionOf(shape, across, down) {
	const context = new OffscreenCanvas(across.size, down.size).getContext('2d', {
		willReadFrequently: true
	});
	context.scale(across.size / across.length, down.size / down.length);
	context.translate(-across.start, -down.start);
	context.fill(outline(shape));
	const { data } = context.getImageData(0, 0, across.size, down.size);
	return Float32Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4 + 3] > 127 ? 1 : 0));
}

/** The letters as a picture in one colour. */
export function painted({ width, height, letters }, [red, green, blue]) {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext('2d');
	const picture = context.createImageData(width, height);
	letters.forEach((letter, i) => {
		if (letter) picture.data.set([red, green, blue, 255], i * 4);
	});
	context.putImageData(picture, 0, 0);
	return canvas.transferToImageBitmap();
}

/**
 * The letters covered with the colour of the paper around them.
 * Nothing if that is artwork, which one colour can't replace.
 */
export function covered(found, shape, pageHeight) {
	const { left, top, width, height, letters, crop } = found;
	const wider = grown(letters, width, height, Math.max(2, Math.round(pageHeight / 600)));
	const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
	context.translate(-left, -top);
	context.fill(outline(shape));
	const region = context.getImageData(0, 0, width, height).data;

	const paper = [[], [], []];
	for (let i = 0; i < letters.length; i++) {
		if (wider[i] || region[i * 4 + 3] < 255) continue;
		paper.forEach((values, c) => values.push(crop[i * 4 + c]));
	}
	if (!paper[0].length) return null;
	const colour = paper.map(median);
	const flat = paper[0].filter((_, i) =>
		paper.every((values, c) => Math.abs(values[i] - colour[c]) < FLAT)
	).length;
	if (flat < paper[0].length * 0.75) return null;
	return painted({ width, height, letters: wider }, colour);
}

function grown(letters, width, height, by) {
	const wide = new Uint8Array(letters.length);
	letters.forEach((letter, i) => {
		if (!letter) return;
		const x = i % width;
		wide.fill(1, i - Math.min(by, x), i + Math.min(by, width - 1 - x) + 1);
	});
	const result = new Uint8Array(letters.length);
	wide.forEach((letter, i) => {
		if (!letter) return;
		for (let y = -by; y <= by; y++) {
			const at = i + y * width;
			if (at >= 0 && at < result.length) result[at] = 1;
		}
	});
	return result;
}
