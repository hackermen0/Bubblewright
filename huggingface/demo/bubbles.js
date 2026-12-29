// Finding speech bubbles, the same way as Backend/yolo.py in Bubblewright.

import { KERNELS, resize, toByte } from './picture.js';

const SIZE = 1024; // the page's longer side, as the model sees it
const STRIDE = 32;
const GREY = 114;
const LEAST_SURE = 0.2;
const MOST_OVERLAP = 0.7;
const SHAPES = 32; // the basic shapes that every bubble is mixed from

/** The bubbles of a page, each with its outline and how sure the model is. */
export async function findBubbles(model, page) {
	const { pixels, width, height, scale, left, top } = fitPage(page);
	const { output0, output1 } = await model.run({
		images: model.tensor(pixels, [1, 3, height, width])
	});
	const shapes = { data: output1.data, height: output1.dims[2], width: output1.dims[3] };
	const cell = width / shapes.width;

	return withoutRepeats(candidates(output0.data, output0.dims[2]))
		.map(({ box, score, weights }) => {
			const shape = trace(mix(shapes, weights, box, cell), shapes.width, shapes.height);
			// The shape is coarser than the box, so it is cut off at the box again.
			const points = shape.map(([x, y]) => [
				clamp((clamp(x * cell, box[0], box[2]) - left) / scale, 0, page.width),
				clamp((clamp(y * cell, box[1], box[3]) - top) / scale, 0, page.height)
			]);
			return { score, points };
		})
		.filter(({ points }) => points.length > 2);
}

/** The page at the model's size, with a thin grey border where its sides don't fit. */
function fitPage(page) {
	const scale = SIZE / Math.max(page.width, page.height);
	const [inWidth, inHeight] = [page.width, page.height].map((side) => Math.round(side * scale));
	const [across, down] = [inWidth, inHeight].map((side) => ((SIZE - side) % STRIDE) / 2);
	const [left, top] = [across, down].map((border) => Math.round(border - 0.1));
	const width = inWidth + across * 2;
	const height = inHeight + down * 2;

	const small = resize(page.data, page.width, page.height, 4, inWidth, inHeight, KERNELS.cvLinear);
	const pixels = new Float32Array(3 * width * height).fill(GREY / 255);
	for (let y = 0; y < inHeight; y++) {
		for (let x = 0; x < inWidth; x++) {
			for (let c = 0; c < 3; c++) {
				const at = (c * height + y + top) * width + x + left;
				pixels[at] = toByte(small[(y * inWidth + x) * 4 + c]) / 255;
			}
		}
	}
	return { pixels, width, height, scale, left, top };
}

function candidates(output, count) {
	const found = [];
	for (let i = 0; i < count; i++) {
		const value = (row) => output[row * count + i];
		const score = value(4);
		if (score <= LEAST_SURE) continue;
		const [x, y, halfWidth, halfHeight] = [value(0), value(1), value(2) / 2, value(3) / 2];
		found.push({
			score,
			box: [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight],
			weights: Array.from({ length: SHAPES }, (_, k) => value(5 + k))
		});
	}
	return found.sort((a, b) => b.score - a.score);
}

function withoutRepeats(found) {
	const kept = [];
	for (const one of found) {
		if (kept.every((other) => overlap(one.box, other.box) <= MOST_OVERLAP)) kept.push(one);
	}
	return kept;
}

function overlap(a, b) {
	const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
	const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
	const shared = Math.max(0, width) * Math.max(0, height);
	const size = (box) => (box[2] - box[0]) * (box[3] - box[1]);
	return shared / (size(a) + size(b) - shared);
}

/** One bubble's shape: above 0 inside it, and never outside its box. */
function mix({ data, width, height }, weights, box, cell) {
	const [x1, y1, x2, y2] = box.map((side) => Math.max(0, Math.round(side / cell)));
	const mixed = new Float32Array(width * height).fill(-0.001);
	for (let y = y1; y < Math.min(y2, height); y++) {
		for (let x = x1; x < Math.min(x2, width); x++) {
			const at = y * width + x;
			mixed[at] = weights.reduce(
				(sum, weight, k) => sum + weight * data[k * width * height + at],
				0
			);
		}
	}
	return mixed;
}

/**
 * The largest outline around values above 0 (marching squares).
 * Every outline runs from one crossed side of a square to the next.
 */
function trace(values, width, height) {
	const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
	const value = (x, y) => (inside(x, y) ? values[y * width + x] : -0.001);
	const next = new Map();
	const places = new Map();

	const crossing = (x1, y1, x2, y2) => {
		const key = `${Math.min(x1, x2)},${Math.min(y1, y2)},${y1 === y2 ? 'across' : 'down'}`;
		if (!places.has(key)) {
			const [a, b] = [value(x1, y1), value(x2, y2)];
			const way = a / (a - b);
			places.set(key, [x1 + (x2 - x1) * way + 0.5, y1 + (y2 - y1) * way + 0.5]);
		}
		return key;
	};

	for (let y = -1; y < height; y++) {
		for (let x = -1; x < width; x++) {
			const corners = [
				[x, y],
				[x + 1, y],
				[x + 1, y + 1],
				[x, y + 1]
			];
			const filled = corners.map(([cx, cy]) => value(cx, cy) > 0);
			if (filled.every((one) => one === filled[0])) continue;
			for (let i = 0; i < 4; i++) {
				if (!filled[i] || filled[(i + 1) % 4]) continue;
				let j = (i + 1) % 4;
				while (!filled[(j + 1) % 4]) j = (j + 1) % 4;
				next.set(
					crossing(...corners[i], ...corners[(i + 1) % 4]),
					crossing(...corners[j], ...corners[(j + 1) % 4])
				);
			}
		}
	}

	let largest = [];
	let most = 0;
	while (next.size) {
		const points = [];
		let [key] = next.keys();
		while (next.has(key)) {
			points.push(places.get(key));
			const following = next.get(key);
			next.delete(key);
			key = following;
		}
		const size = areaOf(points);
		if (size > most) [largest, most] = [points, size];
	}
	return largest;
}

function areaOf(points) {
	let twice = 0;
	points.forEach(([x, y], i) => {
		const [nextX, nextY] = points[(i + 1) % points.length];
		twice += x * nextY - nextX * y;
	});
	return Math.abs(twice) / 2;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
