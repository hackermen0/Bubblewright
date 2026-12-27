/** Saves rendered pages to the user's machine. */
import { layers } from '$lib/stores/Layers.svelte';
import type { MangaPage } from '$lib/stores/EditorTypes';
import { toFileName } from './fileName';
import { drawPageLayers, type DrawnPage } from './pageLayers';
import type { PsdOptions } from './psdLayouts';
import { pageToPsd } from './psd';
import { pictureOf, renderComparison, type CompareView, type PictureKind } from './renderPage';
import { Zip } from './zip';

export type Product = PictureKind | 'psd';

/** The folder of each kind, used when there is more than one, and how its files end. */
const FILES: Record<Product, { folder: string; ending: string }> = {
	finished: { folder: 'Finished pages', ending: '_translated.png' },
	cleaned: { folder: 'Cleaned pages', ending: '_cleaned.png' },
	text: { folder: 'Lettering only', ending: '_lettering.png' },
	psd: { folder: 'Photoshop', ending: '.psd' }
};

function save(blob: Blob, filename: string) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	// The browser may still be reading it.
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) =>
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is empty.'))))
	);
}

const make = (page: DrawnPage, product: Product, psd: PsdOptions) =>
	product === 'psd' ? pageToPsd(page, psd) : toPng(pictureOf(page, product));

export async function exportComparison(
	workspaceId: string | null,
	page: MangaPage,
	compare: CompareView
) {
	const canvas = await renderComparison(workspaceId, page, compare);
	save(await toPng(canvas), `manga_page_${page.pageId}_export.png`);
}

interface ExportOptions {
	/** What the zip file is called. Unpacking it makes a folder with the same name. */
	name: string;
	onpage: (index: number) => void;
	signal: AbortSignal;
	psd: PsdOptions;
}

/** Saves one file as it is, and more as a zip file. Returns the pages that failed. */
export async function exportPages(
	workspaceId: string | null,
	pages: MangaPage[],
	products: Product[],
	{ name, onpage, signal, psd }: ExportOptions
): Promise<MangaPage[]> {
	const zip = new Zip();
	const failed: MangaPage[] = [];
	let made = 0;
	for (const [i, page] of pages.entries()) {
		if (signal.aborted) return [];
		onpage(i);
		try {
			if (products.includes('psd') && page.detected) await layers.find(page);
			const drawn = await drawPageLayers(workspaceId, page);
			const base = toFileName(page.originalFilename.replace(/\.[^.]*$/, '')) || `page_${i + 1}`;
			for (const product of products) {
				const blob = await make(drawn, product, psd);
				if (signal.aborted) return [];
				const { folder, ending } = FILES[product];
				if (pages.length * products.length === 1) save(blob, base + ending);
				else {
					const path = products.length > 1 ? `${folder}/` : '';
					await zip.add(path + base + ending, blob, product !== 'psd');
				}
				made++;
			}
		} catch (error) {
			console.error(`Failed to export page ${page.pageId}:`, error);
			failed.push(page);
		}
	}
	if (made && pages.length * products.length > 1) save(zip.finish(), `${name}.zip`);
	return failed;
}
