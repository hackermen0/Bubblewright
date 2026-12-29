// Resizing the way OpenCV and Pillow do it, because the models were trained on their results.

const cubic = (sharpness) => (distance) => {
	const d = Math.abs(distance);
	if (d < 1) return ((sharpness + 2) * d - sharpness - 3) * d * d + 1;
	if (d < 2) return sharpness * (((d - 5) * d + 8) * d - 4);
	return 0;
};
const linear = (distance) => Math.max(0, 1 - Math.abs(distance));
// How much of a source pixel lies under the new, larger one.
const area = (distance, stretch) => {
	const half = 0.5 / stretch;
	return Math.max(0, Math.min(0.5, distance + half) - Math.max(-0.5, distance - half));
};

// `smooth` looks at more pixels when shrinking, so that no detail is skipped.
export const KERNELS = {
	cvLinear: { weigh: linear, reach: 1, smooth: false },
	cvCubic: { weigh: cubic(-0.75), reach: 2, smooth: false },
	cvArea: { weigh: area, reach: 1, smooth: true },
	pillowLinear: { weigh: linear, reach: 1, smooth: true },
	pillowCubic: { weigh: cubic(-0.5), reach: 2, smooth: true }
};

/** For each new pixel: the first old one that counts, and the weights from there on. */
function mixes(from, to, { weigh, reach, smooth }) {
	const scale = from / to;
	const stretch = smooth ? Math.max(scale, 1) : 1;
	return Array.from({ length: to }, (_, i) => {
		const centre = (i + 0.5) * scale;
		const first = Math.max(0, Math.floor(centre - reach * stretch));
		const last = Math.min(from, Math.ceil(centre + reach * stretch));
		const weights = [];
		for (let j = first; j < last; j++) weights.push(weigh((j + 0.5 - centre) / stretch, stretch));
		const sum = weights.reduce((a, b) => a + b, 0);
		return { first, weights: weights.map((weight) => weight / sum) };
	});
}

/** Resize pixels with any number of channels. Gives numbers with fractions. */
export function resize(pixels, width, height, channels, newWidth, newHeight, kernel) {
	const wide = new Float32Array(newWidth * height * channels);
	mixes(width, newWidth, kernel).forEach(({ first, weights }, x) => {
		for (let y = 0; y < height; y++) {
			for (let c = 0; c < channels; c++) {
				let sum = 0;
				let at = (y * width + first) * channels + c;
				for (const weight of weights) {
					sum += pixels[at] * weight;
					at += channels;
				}
				wide[(y * newWidth + x) * channels + c] = sum;
			}
		}
	});

	const row = newWidth * channels;
	const result = new Float32Array(row * newHeight);
	mixes(height, newHeight, kernel).forEach(({ first, weights }, y) => {
		weights.forEach((weight, i) => {
			const from = (first + i) * row;
			for (let x = 0; x < row; x++) result[y * row + x] += wide[from + x] * weight;
		});
	});
	return result;
}

export const toByte = (value) => Math.min(255, Math.max(0, Math.round(value)));

export function median(values) {
	const sorted = Float32Array.from(values).sort();
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** A part of the page as RGBA pixels. It is white past the page's edge, and outside `shape`. */
export function cutOut(page, left, top, width, height, shape) {
	const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
	context.fillStyle = '#fff';
	context.fillRect(0, 0, width, height);
	context.translate(-left, -top);
	if (shape) context.clip(outline(shape));
	context.drawImage(page, 0, 0);
	return context.getImageData(0, 0, width, height).data;
}

export function outline(points) {
	const path = new Path2D();
	points.forEach(([x, y]) => path.lineTo(x, y));
	path.closePath();
	return path;
}

export function boxAround(points) {
	const across = points.map(([x]) => x);
	const down = points.map(([, y]) => y);
	return {
		left: Math.min(...across),
		top: Math.min(...down),
		right: Math.max(...across),
		bottom: Math.max(...down)
	};
}
