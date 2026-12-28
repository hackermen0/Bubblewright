/** Lets the user save a file, like a download. */
export function saveFile(blob: Blob, filename: string) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	// The browser may still be reading it.
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
