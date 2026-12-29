// Reading Japanese with CharSpot, the same way as Backend/ocr/reader.py in Bubblewright.

import { KERNELS, median, resize, toByte } from './picture.js';

const CELL = 16; // the model sees pictures in squares of this many pixels
const MOST_CELLS = 256;
// Behind the letters, the model has one unused place and then these.
const PAIRS = ['!!', '!?', '?!', '??'];
const MARKS = ['', ...PAIRS, ...['!', '?'].flatMap((mark) => PAIRS.map((pair) => mark + pair))];
// Pieces of a bubble's outline look like these, but lie closer to its edge than lettering does.
const LIKE_AN_OUTLINE = new Set('ー一…、!()（）[]【】「」');
const EDGE = 0.003; // of the page's height

export const lettersOf = (vocabulary) => [...JSON.parse(vocabulary).characters, ...MARKS];

/** The text in a picture that was cut out of the page. `shape` is the bubble's outline, if any. */
export async function readWithCharSpot({ model, letters }, picture, shape, pageHeight) {
	const { scale, down, across } = largestGrid(picture.width, picture.height);
	const pixels = fitted(picture, scale, across * CELL, down * CELL);
	const { ids, order, boxes } = await model.run({
		img: model.tensor(pixels, [1, 3, down * CELL, across * CELL])
	});

	let text = '';
	for (const place of order.data) {
		const i = Number(place);
		const letter = letters[Number(ids.data[i])];
		if (shape && LIKE_AN_OUTLINE.has(letter)) {
			const [left, top, right, bottom] = boxes.data.slice(i * 4, i * 4 + 4);
			const x = (left + right) / 2 / scale + picture.left;
			const y = (top + bottom) / 2 / scale + picture.top;
			if (toEdge(shape, x, y) <= EDGE * pageHeight) continue;
		}
		text += letter;
	}
	return text;
}

/** The picture as large as the model takes it, filled up with the colour of its border. */
function fitted(picture, scale, width, height) {
	const inWidth = Math.min(Math.max(Math.round(picture.width * scale), 1), width);
	const inHeight = Math.min(Math.max(Math.round(picture.height * scale), 1), height);
	const { data } = picture;
	const large = resize(
		data,
		picture.width,
		picture.height,
		4,
		inWidth,
		inHeight,
		KERNELS.pillowCubic
	).map(toByte);

	const size = width * height;
	const pixels = new Float32Array(3 * size);
	for (let c = 0; c < 3; c++) {
		const colour = (x, y) => large[(y * inWidth + x) * 4 + c];
		const border = [];
		for (let x = 0; x < inWidth; x++) border.push(colour(x, 0), colour(x, inHeight - 1));
		for (let y = 0; y < inHeight; y++) border.push(colour(0, y), colour(inWidth - 1, y));
		pixels.fill(Math.floor(median(border)), c * size, (c + 1) * size);
		for (let y = 0; y < inHeight; y++) {
			for (let x = 0; x < inWidth; x++) pixels[c * size + y * width + x] = colour(x, y);
		}
	}
	return pixels;
}

/** How far a picture can be enlarged, and how many squares it then has down and across. */
function largestGrid(width, height) {
	const squares = (scale) => [height, width].map((side) => Math.ceil((side * scale) / CELL));
	let fits = 0;
	let tooLarge = (MOST_CELLS * CELL) / Math.max(width, height) + 1;
	for (let i = 0; i < 40; i++) {
		const middle = (fits + tooLarge) / 2;
		const [down, across] = squares(middle);
		if (down * across <= MOST_CELLS) fits = middle;
		else tooLarge = middle;
	}
	const [down, across] = squares(fits);
	return { scale: fits, down, across };
}

/** How far inside the outline a place is. Below 0 outside it. */
function toEdge(shape, x, y) {
	let nearest = Infinity;
	let inside = false;
	shape.forEach(([x1, y1], i) => {
		const [x2, y2] = shape[(i + 1) % shape.length];
		const [width, height] = [x2 - x1, y2 - y1];
		const along = ((x - x1) * width + (y - y1) * height) / (width ** 2 + height ** 2 || 1);
		const way = Math.min(1, Math.max(0, along));
		nearest = Math.min(nearest, Math.hypot(x - x1 - way * width, y - y1 - way * height));
		if (y1 > y !== y2 > y && x < x1 + (width * (y - y1)) / height) inside = !inside;
	});
	return inside ? nearest : -nearest;
}
