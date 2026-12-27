import { describe, expect, it } from 'vitest';
import { crc32, Zip } from './zip';

const text = (value: string) => new TextEncoder().encode(value);

async function inflate(data: Uint8Array<ArrayBuffer>) {
	const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads the files of a zip by its directory, as other programs do. */
async function unzip(blob: Blob) {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	const view = new DataView(bytes.buffer);
	const end = bytes.length - 22;
	expect(view.getUint32(end, true)).toBe(0x06054b50);
	const files: Record<string, { method: number; content: string }> = {};
	let at = view.getUint32(end + 16, true);
	for (let i = 0; i < view.getUint16(end + 10, true); i++) {
		expect(view.getUint32(at, true)).toBe(0x02014b50);
		const [method, crc] = [view.getUint16(at + 10, true), view.getUint32(at + 16, true)];
		const [packed, size] = [view.getUint32(at + 20, true), view.getUint32(at + 24, true)];
		const [length, local] = [view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
		expect(view.getUint32(local, true)).toBe(0x04034b50);
		const start = local + 30 + length;
		const data = bytes.slice(start, start + packed);
		const content = method === 8 ? await inflate(data) : data;
		expect(content.length).toBe(size);
		expect(crc32(content)).toBe(crc);
		const name = new TextDecoder().decode(bytes.slice(at + 46, at + 46 + length));
		files[name] = { method, content: new TextDecoder().decode(content) };
		at += 46 + length;
	}
	expect(at).toBe(end);
	return files;
}

describe('Zip', () => {
	it('gives back what was put in, packed where that helps', async () => {
		const zip = new Zip();
		await zip.add('Pages/01.png', new Blob([text('aaaa'.repeat(500))]), true);
		await zip.add('Photoshop/竜児.psd', new Blob([text('bbbb'.repeat(500))]));
		await zip.add('tiny.psd', new Blob([text('x')]));
		expect(await unzip(zip.finish())).toEqual({
			'Pages/01.png': { method: 0, content: 'aaaa'.repeat(500) },
			'Photoshop/竜児.psd': { method: 8, content: 'bbbb'.repeat(500) },
			'tiny.psd': { method: 0, content: 'x' }
		});
	});

	it('keeps files of the same name apart', async () => {
		const zip = new Zip();
		for (const name of ['a/1.png', 'a/1.PNG', 'b/1.png', 'a/1.png']) {
			await zip.add(name, new Blob([text(name)]));
		}
		expect(Object.keys(await unzip(zip.finish()))).toEqual([
			'a/1.png',
			'a/1 (2).PNG',
			'b/1.png',
			'a/1 (3).png'
		]);
	});

	it('knows the checksum', () => expect(crc32(text('123456789'))).toBe(0xcbf43926));
});
