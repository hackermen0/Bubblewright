import type { Psd } from 'ag-psd';
import type { DrawnPage } from './pageLayers';
import { linkedFiles, type Embedded } from './psdExtras';
import { psdLayers, type PsdOptions } from './psdLayouts';
import { pictureOf } from './renderPage';

export async function pageToPsd(page: DrawnPage, options: PsdOptions): Promise<Blob> {
	const { writePsd } = await import('ag-psd'); // large, and only needed here
	const buffer = writePsd(await psdOf(page, options), {
		noBackground: true,
		generateThumbnail: true
	});
	return new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
}

export async function psdOf(page: DrawnPage, options: PsdOptions): Promise<Psd> {
	const embedded: Embedded[] = [];
	const children = psdLayers(page, options, embedded);
	return {
		width: page.width,
		height: page.height,
		// What programs show that don't read layers
		canvas: pictureOf(page, 'finished'),
		children,
		linkedFiles: embedded.length ? await linkedFiles(embedded) : undefined,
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
