// The page: choosing a picture, running the models, and showing what they found.

const EXAMPLES = [
	{ file: 'E34P05', episode: 34, page: 5 },
	{ file: 'E24P03', episode: 24, page: 3 },
	{ file: 'E34P08', episode: 34, page: 8 }
];
const READERS = {
	charspot: {
		name: 'CharSpot v2 small',
		link: 'https://huggingface.co/muscgab/manga-ocr-charspot-v2-small',
		size: ' by muscgab, 42 MB'
	},
	mangaocr: {
		name: 'MangaOCR for ONNX',
		link: 'https://huggingface.co/bubblewright/manga-ocr-onnx',
		size: ', from kha-white’s model, 230 MB'
	}
};
const MEGABYTES = { bubbles: 54.6, letters: 10.1, charspot: 41.8, looker: 176.5, writer: 54 };
const MOST_PIXELS = 16e6; // iPhones can't draw larger pictures
const SMALLEST_BOX = 0.01; // of the page's width; a smaller one was a click

const $ = (id) => document.getElementById(id);
const make = (name, attributes = {}) => {
	const element = document.createElementNS('http://www.w3.org/2000/svg', name);
	Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
	return element;
};

// What is on the table: its size, and the bubbles and sound effects found so far.
let page;
let chosen;
let busy = false;

// The worker

const worker = new Worker(`./worker.js${location.search}`, { type: 'module' });
const waiting = new Map();
let arriving = {};
let asked = 0;

function ask(task, input = {}, handOver = []) {
	return new Promise((resolve, reject) => {
		waiting.set(++asked, { resolve, reject });
		worker.postMessage({ id: asked, task, ...input }, handOver);
	});
}

worker.addEventListener('message', ({ data }) => {
	if (data.model) return showDownload(data);
	const { resolve, reject } = waiting.get(data.id);
	waiting.delete(data.id);
	if (data.error) reject(new Error(data.error));
	else resolve(data.result);
});
worker.addEventListener('error', () => {
	waiting.forEach(({ reject }) => reject(new Error('this browser can’t run the models')));
	waiting.clear();
});

// Messages

function say(text, isWrong = false) {
	$('status').textContent = text;
	$('status').classList.toggle('wrong', isWrong);
	$('progress').hidden = true;
}

function showDownload({ model, loaded }) {
	const isHere = (name) => arriving[name] >= MEGABYTES[name] - 0.1;
	// A new download, so the ones before it no longer count.
	if (!(model in arriving) && Object.keys(arriving).every(isHere)) arriving = {};
	arriving[model] = loaded / 1e6;
	const models = Object.keys(arriving);
	const total = models.reduce((sum, name) => sum + MEGABYTES[name], 0);
	const done = Math.min(
		total,
		models.reduce((sum, name) => sum + arriving[name], 0)
	);
	if (models.every(isHere)) say('Starting the model…');
	else {
		$('status').textContent = `Downloading: ${Math.round(done)} of ${Math.round(total)} MB`;
		$('progress').hidden = false;
		$('progress').value = done / total;
	}
}

/** Do something with the models, with the buttons off meanwhile. */
async function during(work) {
	if (busy) return;
	const mine = page;
	setBusy(true);
	try {
		await work(mine);
	} catch (error) {
		console.error(error);
		say(`That didn’t work (${error.message}). Check your connection and try again.`, true);
	} finally {
		setBusy(false);
	}
}

function setBusy(is) {
	busy = is;
	for (const id of ['all', 'bubbles', 'letters', 'read', 'effect', 'reader']) $(id).disabled = is;
}

// The page

async function openPicture(file, example) {
	let picture;
	try {
		picture = await createImageBitmap(file);
	} catch {
		return say('This file isn’t a picture your browser can open. Try a JPG, PNG or WebP.', true);
	}
	const shrink = Math.min(1, Math.sqrt(MOST_PIXELS / (picture.width * picture.height)));
	if (shrink < 1) {
		picture = await createImageBitmap(picture, {
			resizeWidth: Math.round(picture.width * shrink),
			resizeQuality: 'high'
		});
	}

	const { width, height } = picture;
	page = { width, height, regions: [], hasBubbles: false };
	chosen = null;
	for (const id of ['art', 'lettering']) Object.assign($(id), { width, height });
	$('art').getContext('2d').drawImage(picture, 0, 0);
	$('page').parentElement.style.setProperty('--ratio', width / height);
	$('outlines').setAttribute('viewBox', `0 0 ${width} ${height}`);
	const step = width / 90;
	$('tone').setAttribute('width', step);
	$('tone').setAttribute('height', step);
	for (const [name, value] of [
		['cx', step / 2],
		['cy', step / 2],
		['r', step * 0.27]
	]) {
		$('tone').firstElementChild.setAttribute(name, value);
	}

	$('credit').replaceChildren(...creditOf(example));
	document.querySelectorAll('#examples button').forEach((button) => {
		button.setAttribute('aria-pressed', button.value === example?.file);
	});
	setMarking(false);
	show();
	say('');
	await ask('open', { picture }, [picture]);
}

function creditOf(example) {
	if (!example) return [];
	const link = (text, href) =>
		Object.assign(document.createElement('a'), {
			textContent: text,
			href,
			target: '_blank',
			rel: 'noopener'
		});
	return [
		link('Pepper&Carrot', 'https://www.peppercarrot.com'),
		`, episode ${example.episode}, page ${example.page}, by David Revoy. Japanese by guruguru. `,
		link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
	];
}

// The three models

async function findBubbles(mine) {
	if (mine.hasBubbles) return;
	say('Finding the bubbles…');
	const bubbles = await ask('bubbles');
	if (page !== mine) return;
	const top = ({ points }) => Math.min(...points.map(([, y]) => y));
	mine.regions = [
		...bubbles.sort((a, b) => top(a) - top(b)).map((bubble) => ({ ...bubble, texts: {} })),
		...mine.regions
	];
	mine.hasBubbles = true;
	show();
	say(countOf(bubbles.length));
}

const countOf = (bubbles) =>
	bubbles
		? `Found ${bubbles} ${bubbles === 1 ? 'bubble' : 'bubbles'}.`
		: 'Found no bubbles. You can still mark a sound effect.';

/** Go through the bubbles and sound effects that `isDone` doesn't have yet. */
async function forEach(mine, doing, isDone, work) {
	const left = mine.regions.filter((region) => !isDone(region));
	for (const [i, region] of left.entries()) {
		if (page !== mine) return;
		say(left.length > 1 ? `${doing}: ${i + 1} of ${left.length}` : `${doing}…`);
		await work(region);
		if (page === mine) show();
	}
}

async function markLetters(mine) {
	const isDone = (region) => region.letters;
	await forEach(mine, 'Marking letters', isDone, async (region) => {
		const { points, isEffect } = region;
		region.letters = await ask('letters', { points, isEffect });
	});
}

async function read(mine) {
	const reader = $('reader').value;
	const isDone = (region) => region.texts[reader] !== undefined;
	await forEach(mine, 'Reading', isDone, async (region) => {
		const { points, isEffect } = region;
		region.texts[reader] = await ask('text', { points, isEffect, reader });
	});
}

const STEPS = {
	bubbles: [findBubbles],
	letters: [findBubbles, markLetters],
	read: [findBubbles, read],
	all: [findBubbles, markLetters, read]
};
for (const [id, steps] of Object.entries(STEPS)) {
	$(id).addEventListener('click', () =>
		during(async (mine) => {
			for (const step of steps) if (page === mine) await step(mine);
			if (page !== mine) return;
			const found = countOf(mine.regions.filter((region) => !region.isEffect).length);
			say(steps.includes(read) && mine.regions.length ? `${found} The text is below.` : found);
		})
	);
}

// Showing what was found

function show() {
	const { regions, height } = page;
	const reader = $('reader').value;
	const hasLetters = regions.some((region) => region.letters);
	$('view').hidden = !hasLetters;
	showLetters();

	const size = height / 80;
	$('regions').replaceChildren(
		...regions.map((region, i) => {
			const { points, isEffect } = region;
			const kind = isEffect ? 'Sound effect' : 'Bubble';
			const group = make('g', {
				class: `region${isEffect ? ' effect' : ''}`,
				'data-region': i,
				role: 'button',
				tabindex: 0,
				'aria-label': `${kind} ${i + 1}`
			});
			const x = Math.max(size, Math.min(...points.map(([across]) => across)) - size / 2);
			const y = Math.max(size, Math.min(...points.map(([, down]) => down)) - size / 2);
			const number = make('text', { x, y, 'font-size': size * 1.2 });
			number.textContent = i + 1;
			group.append(
				make('path', { d: `M${points.map((point) => point.join(' ')).join('L')}Z` }),
				make('circle', { cx: x, cy: y, r: size }),
				number
			);
			group.addEventListener('click', () => choose(region));
			group.addEventListener('keydown', (event) => {
				if (event.key !== 'Enter' && event.key !== ' ') return;
				event.preventDefault();
				choose(region);
			});
			return group;
		})
	);

	const withText = regions.filter((region) => region.texts[reader] !== undefined);
	$('found').hidden = !withText.length;
	$('texts').replaceChildren(
		...withText.map((region) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.dataset.region = regions.indexOf(region);
			const number = document.createElement('span');
			number.className = 'number';
			number.textContent = regions.indexOf(region) + 1;
			const text = document.createElement('span');
			if (region.texts[reader]) {
				text.lang = 'ja';
				text.textContent = region.texts[reader];
			} else {
				text.className = 'none';
				text.textContent = 'No text found';
			}
			button.append(number, text);
			button.addEventListener('click', () => choose(region));
			const item = document.createElement('li');
			item.append(button);
			return item;
		})
	);
	showChosen();
}

function showLetters() {
	const view = document.querySelector('[name=view]:checked').value;
	const context = $('lettering').getContext('2d');
	context.clearRect(0, 0, page.width, page.height);
	for (const { letters } of page.regions) {
		// Where the paper isn't one colour, covered letters would leave a patch.
		if (letters?.[view]) context.drawImage(letters[view], letters.left, letters.top);
	}
}

function showChosen() {
	document.querySelectorAll('[data-region]').forEach((element) => {
		element.classList.toggle('chosen', page.regions[element.dataset.region] === chosen);
	});
}

function choose(region) {
	chosen = region;
	showChosen();
	$('texts').querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
}

// Marking a sound effect

let start;

const HELP = {
	choosing: 'Click a bubble to find its text in the list.',
	marking: 'Drag a box around the lettering.'
};

function setMarking(is) {
	start = null;
	$('drawn').hidden = true;
	$('page').classList.toggle('marking', is);
	$('effect').setAttribute('aria-pressed', is);
	$('effect-help').textContent = is ? HELP.marking : HELP.choosing;
}

const isMarking = () => $('page').classList.contains('marking');

function placeOf(event) {
	const box = $('page').getBoundingClientRect();
	const within = (value) => Math.min(1, Math.max(0, value));
	return [
		within((event.clientX - box.left) / box.width) * page.width,
		within((event.clientY - box.top) / box.height) * page.height
	];
}

function boxTo(event) {
	const [x, y] = placeOf(event);
	const [left, right] = [start[0], x].sort((a, b) => a - b);
	const [top, bottom] = [start[1], y].sort((a, b) => a - b);
	return { left, top, right, bottom };
}

$('effect').addEventListener('click', () => setMarking(!isMarking()));
$('page').addEventListener('pointerdown', (event) => {
	if (!isMarking()) return;
	$('page').setPointerCapture(event.pointerId);
	start = placeOf(event);
});
$('page').addEventListener('pointermove', (event) => {
	if (!start) return;
	const { left, top, right, bottom } = boxTo(event);
	const drawn = { x: left, y: top, width: right - left, height: bottom - top };
	Object.entries(drawn).forEach(([key, value]) => $('drawn').setAttribute(key, value));
	$('drawn').hidden = false;
});
$('page').addEventListener('pointercancel', () => setMarking(false));
$('page').addEventListener('pointerup', (event) => {
	if (!start) return;
	const { left, top, right, bottom } = boxTo(event);
	setMarking(false);
	if (Math.min(right - left, bottom - top) < page.width * SMALLEST_BOX) return;
	const points = [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom]
	];
	const effect = { points, isEffect: true, texts: {} };
	page.regions.push(effect);
	chosen = effect;
	show();
	during(async (mine) => {
		await markLetters(mine);
		await read(mine);
		if (page === mine) say(effect.texts[$('reader').value] ? 'Read the sound effect.' : '');
	});
});

// Everything else on the page

function showReader() {
	const { name, link, size } = READERS[$('reader').value];
	$('reader-link').textContent = name;
	$('reader-link').href = link;
	$('reader-size').textContent = size;
}

$('reader').addEventListener('change', () => {
	showReader();
	show();
});
$('view').addEventListener('change', showLetters);
$('file').addEventListener('change', ({ target }) => {
	if (target.files[0]) openPicture(target.files[0]);
	target.value = '';
});
$('copy').addEventListener('click', async () => {
	const texts = page.regions.map((region) => region.texts[$('reader').value]).filter(Boolean);
	try {
		await navigator.clipboard.writeText(texts.join('\n'));
		say('Copied.');
	} catch {
		say('Your browser didn’t allow copying.', true);
	}
});

addEventListener('dragover', (event) => {
	event.preventDefault();
	$('page').classList.add('dropping');
});
addEventListener('dragleave', (event) => {
	if (!event.relatedTarget) $('page').classList.remove('dropping');
});
addEventListener('drop', (event) => {
	event.preventDefault();
	$('page').classList.remove('dropping');
	if (event.dataTransfer.files[0]) openPicture(event.dataTransfer.files[0]);
});
addEventListener('paste', (event) => {
	if (event.clipboardData.files[0]) openPicture(event.clipboardData.files[0]);
});

async function openExample(example) {
	const response = await fetch(`./examples/${example.file}.jpg`);
	await openPicture(await response.blob(), example);
}

$('examples').append(
	...EXAMPLES.map((example) => {
		const button = document.createElement('button');
		Object.assign(button, { type: 'button', value: example.file });
		const picture = new Image();
		picture.src = `./examples/${example.file}.jpg`;
		picture.alt = `Pepper&Carrot ${example.episode}, page ${example.page}`;
		button.append(picture);
		button.addEventListener('click', () => openExample(example));
		return button;
	})
);

showReader();
await openExample(EXAMPLES[0]);
if (!(await ask('graphics'))) {
	say('Your browser doesn’t offer its graphics card, so finding bubbles takes about 10 seconds.');
}
