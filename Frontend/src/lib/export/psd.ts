import type { Psd } from 'ag-psd';
import type { DrawnPage } from './pageLayers';
import { psdLayers, type PsdOptions } from './psdLayouts';
import { pictureOf } from './renderPage';

export async function pageToPsd(page: DrawnPage, options: PsdOptions): Promise<Blob> {
	const { writePsd } = await import('ag-psd'); // large, and only needed here
	const buffer = writePsd(psdOf(page, options), { noBackground: true, generateThumbnail: true });
	return new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
}

export function psdOf(page: DrawnPage, options: PsdOptions): Psd {
	return {
		width: page.width,
		height: page.height,
		// What programs show that don't read layers
		canvas: pictureOf(page, 'finished'),
		children: psdLayers(page, options),
		// With this many, a point is a pixel, so sizes of text are what they are in the editor
		imageResources: {
			resolutionInfo: {
				horizontalResolution: 72,
				horizontalResolutionUnit: 'PPI',
				widthUnit: 'Inches',
				verticalResolution: 72,
				verticalResolutionUnit: 'PPI',
				heightUnit: 'Inches'
			}
		}
	};
}
