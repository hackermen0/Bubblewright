// Reading Japanese with MangaOCR, the way the original package does it: one part looks at the
// picture, the other writes the text, and the four likeliest beginnings are followed.

import { KERNELS, resize, toByte } from './picture.js';

const SIDE = 224;
const [START, END] = [2, 3];
const SPECIAL = 5; // the first letters of the vocabulary are marks such as START and END
const BEAMS = 4;
const MOST_LETTERS = 300;
const [HEADS, HEAD_SIZE] = [12, 64];
const PAST = ['key0', 'value0', 'key1', 'value1'];

export async function readWithMangaOcr({ looker, writer, letters }, picture) {
	const seen = await looker.run({
		pixels: looker.tensor(greySquare(picture), [1, 3, SIDE, SIDE])
	});
	const found = await write(writer, seen);
	return tidy(
		found
			.filter((letter) => letter >= SPECIAL)
			.map((letter) => letters[letter].replace(/^##/, ''))
			.join('')
	);
}

function greySquare({ data, width, height }) {
	const grey = new Uint8Array(width * height);
	for (let i = 0; i < grey.length; i++) {
		const [red, green, blue] = data.subarray(i * 4, i * 4 + 3);
		grey[i] = (red * 19595 + green * 38470 + blue * 7471 + 0x8000) >> 16; // as Pillow does
	}
	const square = resize(grey, width, height, 1, SIDE, SIDE, KERNELS.pillowLinear);
	const pixels = new Float32Array(3 * square.length);
	const one = square.map((value) => toByte(value) / 127.5 - 1);
	for (let c = 0; c < 3; c++) pixels.set(one, c * one.length);
	return pixels;
}

async function write(writer, picture) {
	let texts = Array.from({ length: BEAMS }, () => [START]);
	// All four begin the same, so only the first one counts at first.
	let scores = texts.map((_, i) => (i ? -1e9 : 0));
	let memory = PAST.map(() => new Float32Array(0));
	let finished = [];

	for (let length = 1; length < MOST_LETTERS; length++) {
		const past = PAST.map((name, i) => [
			`past_${name}`,
			writer.tensor(memory[i], [BEAMS, HEADS, length - 1, HEAD_SIZE])
		]);
		const last = texts.map((text) => BigInt(text.at(-1)));
		const output = await writer.run({
			letters: writer.tensor(BigInt64Array.from(last), [BEAMS, 1]),
			position: writer.tensor(BigInt64Array.of(BigInt(length - 1)), [1, 1]),
			...picture,
			...Object.fromEntries(past)
		});

		const best = likeliest(output.logits, texts, scores);
		const isLast = length === MOST_LETTERS - 1;
		const unfinished = [];
		best.forEach(({ beam, letter, score }, rank) => {
			if (letter !== END && !isLast) unfinished.push({ beam, letter, score });
			// Longer texts add up more doubt, so the score allows for the length.
			else if (rank < BEAMS) finished.push({ score: score / length ** 2, text: texts[beam] });
		});
		finished = finished.sort((a, b) => b.score - a.score).slice(0, BEAMS);
		if (isLast || finished.length === BEAMS) break;

		const going = unfinished.slice(0, BEAMS);
		texts = going.map(({ beam, letter }) => [...texts[beam], letter]);
		scores = going.map(({ score }) => score);
		memory = PAST.map((name) => {
			const { data } = output[`new_${name}`];
			const size = data.length / BEAMS;
			const kept = new Float32Array(data.length);
			going.forEach(({ beam }, i) =>
				kept.set(data.subarray(beam * size, (beam + 1) * size), i * size)
			);
			return kept;
		});
	}
	return finished[0].text;
}

/** The best ways to go on: twice as many as are followed, because some of them may be an end. */
function likeliest({ data, dims }, texts, scores) {
	const size = dims[1];
	const best = [];
	texts.forEach((text, beam) => {
		const row = data.subarray(beam * size, (beam + 1) * size);
		const highest = row.reduce((a, b) => Math.max(a, b), -Infinity);
		const total = Math.log(row.reduce((sum, value) => sum + Math.exp(value - highest), 0));
		const repeats = afterRepeat(text);
		row.forEach((value, letter) => {
			if (repeats.has(letter)) return;
			const score = value - highest - total + scores[beam];
			if (best.length === 2 * BEAMS && score <= best.at(-1).score) return;
			const place = best.findIndex((one) => one.score < score);
			best.splice(place < 0 ? best.length : place, 0, { beam, letter, score });
			best.length = Math.min(best.length, 2 * BEAMS);
		});
	});
	return best;
}

/** Letters that would write the same three letters in a row a second time. */
function afterRepeat(text) {
	const [before, last] = text.slice(-2);
	return new Set(text.filter((_, i) => i > 1 && text[i - 2] === before && text[i - 1] === last));
}

/** The same clean-up as manga-ocr: no spaces, dots as "...", full-width letters. */
function tidy(text) {
	return text
		.replace(/\s/g, '')
		.replaceAll('…', '...')
		.replace(/[・.]{2,}/g, (dots) => '.'.repeat(dots.length))
		.replace(/[!-~]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 0xfee0))
		.replace(/[\uff61-\uff9f]+/g, (kana) => kana.normalize('NFKC'));
}
