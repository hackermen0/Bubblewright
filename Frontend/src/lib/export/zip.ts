/**
 * Writes a zip file of a whole chapter. The parts are blobs, which the browser can keep on
 * disk, so that hundreds of megabytes of Photoshop files don't have to fit in memory.
 */
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
	for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
	return n;
});

export function crc32(data: Uint8Array): number {
	let crc = ~0;
	for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 255];
	return ~crc >>> 0;
}

/** Larger files need another format, which no chapter should. */
const LARGEST = 0xffffffff;
const [STORED, DEFLATED] = [0, 8];

/** A record of numbers: its signature, then each value with its size in bytes. */
function record(
	signature: number,
	fields: [value: number, bytes: 2 | 4][]
): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(4 + fields.reduce((sum, [, size]) => sum + size, 0));
	const view = new DataView(bytes.buffer);
	view.setUint32(0, signature, true);
	let at = 4;
	for (const [value, size] of fields) {
		if (size === 2) view.setUint16(at, value, true);
		else view.setUint32(at, value, true);
		at += size;
	}
	return bytes;
}

async function deflated(blob: Blob): Promise<Blob> {
	const stream = blob.stream().pipeThrough(new CompressionStream('deflate-raw'));
	return new Response(stream).blob();
}

export class Zip {
	private parts: BlobPart[] = [];
	private directory: BlobPart[] = [];
	private names = new Set<string>();
	private size = 0;
	private directorySize = 0;
	private now = new Date();

	/** Adds a file. A name that is taken gets a number. `isPacked` files don't get any smaller. */
	async add(name: string, content: Blob, isPacked = false) {
		const path = new TextEncoder().encode(this.freeName(name));
		const crc = crc32(new Uint8Array(await content.arrayBuffer()));
		const packed = isPacked ? content : await deflated(content);
		const [method, data] = packed.size < content.size ? [DEFLATED, packed] : [STORED, content];
		const { now } = this;
		const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		const about: [number, 2 | 4][] = [
			[20, 2], // version needed
			[0x0800, 2], // names are UTF-8
			[method, 2],
			[time, 2],
			[date, 2],
			[crc, 4],
			[data.size, 4],
			[content.size, 4],
			[path.length, 2],
			[0, 2]
		];
		const entry = record(0x02014b50, [
			[20, 2],
			...about,
			[0, 2],
			[0, 2],
			[0, 2],
			[0, 4],
			[this.size, 4]
		]);
		const header = record(0x04034b50, about);
		this.directory.push(entry, path);
		this.directorySize += entry.length + path.length;
		this.parts.push(header, path, data);
		this.size += header.length + path.length + data.size;
		if (this.size > LARGEST) throw new Error('This is more than 4 GB. Export fewer pages at once.');
	}

	private freeName(name: string): string {
		const [, start, extension] = name.match(/^(.*?)(\.[^./]*)?$/s)!;
		let free = name;
		for (let i = 2; this.names.has(free.toLowerCase()); i++)
			free = `${start} (${i})${extension ?? ''}`;
		this.names.add(free.toLowerCase());
		return free;
	}

	finish(): Blob {
		const count = this.names.size;
		const end = record(0x06054b50, [
			[0, 2],
			[0, 2],
			[count, 2],
			[count, 2],
			[this.directorySize, 4],
			[this.size, 4],
			[0, 2]
		]);
		return new Blob([...this.parts, ...this.directory, end], { type: 'application/zip' });
	}
}
