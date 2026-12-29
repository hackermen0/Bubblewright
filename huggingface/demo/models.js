// Downloads the models, keeps them in the browser and runs them with ONNX Runtime Web.

const RUNTIME = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const STORE = 'bubblewright-demo-1';
const hub = (repository, commit, file) =>
	`https://huggingface.co/${repository}/resolve/${commit}/${file}`;
const charSpot = (file) =>
	hub('muscgab/manga-ocr-charspot-v2-small', '5ff97a1180b7ba5f3d69ebdb61b145b4be9765f6', file);
const mangaOcr = (file) =>
	hub('bubblewright/manga-ocr-onnx', '5f4c82c8cca9abed01f415c0f7638371c93e29d2', file);

// `graphics`: whether a graphics card makes it faster. It doesn't for pictures that change in size.
const MODELS = {
	bubbles: { url: './models/bubbles.onnx', graphics: true },
	letters: { url: './models/letters.onnx', graphics: true },
	charspot: { url: charSpot('model.onnx'), graphics: false },
	looker: { url: mangaOcr('manga_ocr_encoder.onnx'), graphics: true },
	writer: { url: mangaOcr('manga_ocr_decoder.onnx'), graphics: false }
};
export const VOCABULARIES = {
	charspot: charSpot('vocab.json'),
	mangaocr: mangaOcr('manga_ocr_vocab.txt')
};

let runtime;
const opened = new Map();

/** Start ONNX Runtime. Gives whether the graphics card is used. */
export async function startRuntime(mayUseGraphics) {
	const adapter = mayUseGraphics && (await navigator.gpu?.requestAdapter().catch(() => null));
	const graphics = Boolean(adapter && !adapter.info?.isFallbackAdapter);
	const ort = await import(`${RUNTIME}ort.${graphics ? 'webgpu' : 'wasm'}.min.mjs`);
	ort.env.wasm.numThreads = self.crossOriginIsolated
		? Math.min(4, navigator.hardwareConcurrency || 1)
		: 1;
	ort.env.logLevel = 'error';
	runtime = { ort, graphics };
	return graphics;
}

/** A model, ready to run. `onProgress` gets how many bytes have arrived. */
export function openModel(name, onProgress) {
	if (!opened.has(name)) {
		const opening = open(name, onProgress);
		opened.set(name, opening);
		opening.catch(() => opened.delete(name));
	}
	return opened.get(name);
}

async function open(name, onProgress) {
	const { url, graphics } = MODELS[name];
	const bytes = new Uint8Array(await (await download(url, onProgress)).arrayBuffer());
	const { ort } = runtime;
	const start = (provider) =>
		ort.InferenceSession.create(bytes, { executionProviders: [provider] });

	let onGraphics = graphics && runtime.graphics;
	let session = await start(onGraphics ? 'webgpu' : 'wasm').catch((error) => {
		if (!onGraphics) throw error;
		onGraphics = false;
		return start('wasm');
	});
	return {
		tensor: (data, shape) =>
			new ort.Tensor(data instanceof BigInt64Array ? 'int64' : 'float32', data, shape),
		run: async (input) => {
			try {
				return await session.run(input);
			} catch (error) {
				// Some graphics cards run out of memory or can't do a step. The processor can.
				if (!onGraphics) throw error;
				onGraphics = false;
				session = await start('wasm');
				return session.run(input);
			}
		}
	};
}

/** A file from the browser's store, or else from the internet. */
export async function download(url, onProgress = () => {}) {
	// Private windows may have no store. Then it is downloaded again on the next visit.
	const store = await self.caches?.open(STORE).catch(() => null);
	const kept = await store?.match(url);
	if (kept) return kept;

	const response = await fetch(url);
	if (!response.ok) throw new Error(`${response.status} for ${url}`);
	const parts = [];
	let loaded = 0;
	for (const reader = response.body.getReader(); ; ) {
		const { done, value } = await reader.read();
		if (done) break;
		parts.push(value);
		loaded += value.length;
		onProgress(loaded);
	}
	const file = new Blob(parts);
	await store?.put(url, new Response(file)).catch(() => {});
	return new Response(file);
}
