<script lang="ts">
	import { Dialog } from 'bits-ui';
	import FileDown from '@lucide/svelte/icons/file-down';
	import FileUp from '@lucide/svelte/icons/file-up';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { Button } from '$lib';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import { saveFile } from '$lib/export/saveFile';
	import {
		groupNameOf,
		keyNames,
		keysOf,
		nameOf,
		refusalOf,
		SHORTCUT_GROUPS,
		type ShortcutId
	} from '$lib/shortcuts/keys';
	import { ask } from '$lib/stores/Question.svelte';
	import { shortcuts } from '$lib/stores/Shortcuts.svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	/** The shortcut that waits for new keys. */
	let changing = $state<ShortcutId | null>(null);
	let note = $state<{ text: string; isProblem?: boolean } | null>(null);
	let fileInput: HTMLInputElement;

	$effect(() => {
		if (open) return;
		changing = null;
		note = null;
	});

	// Caught before anything else, so that Escape doesn't close the window as well.
	function handleKey(e: KeyboardEvent) {
		if (!open || !changing) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.key === 'Escape') {
			changing = null;
			return;
		}
		const isRemoval = e.key === 'Backspace' || e.key === 'Delete';
		const keys = isRemoval ? null : keysOf(e);
		if (!isRemoval && !keys) return;
		const refusal = keys && refusalOf(keys);
		if (refusal) {
			note = { text: refusal, isProblem: true };
			return;
		}
		const owner = shortcuts.set(changing, keys);
		note = owner
			? {
					text: `${keyNames(keys!)} was used for “${nameOf(owner)}” (${groupNameOf(owner)}), which has no shortcut now.`
				}
			: null;
		changing = null;
	}

	function exportAll() {
		saveFile(
			new Blob([shortcuts.exported()], { type: 'application/json' }),
			'Bubblewright shortcuts.json'
		);
	}

	async function importAll(file: File | undefined) {
		if (!file) return;
		try {
			shortcuts.import(await file.text());
			note = { text: `Your shortcuts are now those from ${file.name}.` };
		} catch (error) {
			console.error('Failed to import shortcuts:', error);
			note = {
				text: `${file.name} could not be read. Choose a file made with Export in this window.`,
				isProblem: true
			};
		}
	}

	async function reset() {
		const isSure = await ask({
			title: 'Reset all shortcuts?',
			text: 'This sets them back to how they came with Bubblewright. Export yours first if you want to keep them.',
			action: 'Reset all'
		});
		if (!isSure) return;
		shortcuts.reset();
		note = null;
	}
</script>

<svelte:window onkeydowncapture={handleKey} />

<Dialog.Root bind:open={open}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
		<Dialog.Content
			class="bg-surface text-ink max-h-window fixed top-1/2 left-1/2 z-50 flex w-[90vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg p-6 text-sm shadow-lg"
		>
			<div>
				<Dialog.Title class="text-lg font-semibold">Keyboard shortcuts</Dialog.Title>
				<Dialog.Description class="text-muted">
					Click a shortcut, then press the new keys. Backspace removes it. The same key can do
					something else in another tab.
				</Dialog.Description>
			</div>

			<ScrollArea class="-mx-4" contentClass="px-4">
				<div class="gap-x-8 sm:columns-2">
					{#each SHORTCUT_GROUPS as group (group.id)}
						<section class="mb-5 break-inside-avoid">
							<h3 class="mb-1 font-semibold">{group.name}</h3>
							<ul class="divide-line-soft divide-y">
								{#each group.shortcuts as { id, name } (id)}
									{@const keys = shortcuts.keys[id] && keyNames(shortcuts.keys[id])}
									<li class="flex items-center justify-between gap-3 py-1">
										<span class="text-strong">{name}</span>
										<button
											type="button"
											aria-label={changing === id
												? `Press the new keys for ${name}`
												: `${name}: ${keys ?? 'no shortcut'}. Change`}
											onclick={() => {
												changing = changing === id ? null : id;
												note = null;
											}}
											onblur={() => changing === id && (changing = null)}
											class="focus-visible:ring-accent-ink min-w-10 shrink-0 cursor-pointer rounded-md border px-2 py-1 text-xs font-semibold focus-visible:ring-2 focus-visible:outline-none {changing ===
											id
												? 'border-accent-ink bg-accent/15 text-accent-ink'
												: 'border-line-strong bg-sunken hover:border-accent-ink ' +
													(keys ? 'text-ink' : 'text-muted')}"
										>
											{changing === id ? 'Press keys...' : (keys ?? 'None')}
										</button>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>
			</ScrollArea>

			{#if note}
				<p role="status" class={note.isProblem ? 'text-danger' : 'text-soft'}>{note.text}</p>
			{/if}

			<div class="flex flex-wrap items-center gap-2">
				<Button variant="outline" size="sm" icon={FileUp} onclick={() => fileInput.click()}>
					Import
				</Button>
				<Button variant="outline" size="sm" icon={FileDown} onclick={exportAll}>Export</Button>
				<Button
					variant="ghost"
					size="sm"
					icon={RotateCcw}
					disabled={!shortcuts.hasChanges}
					onclick={reset}
				>
					Reset all
				</Button>
				<input
					bind:this={fileInput}
					type="file"
					accept=".json,application/json"
					hidden
					aria-label="Shortcuts to import"
					onchange={(e) => {
						importAll(e.currentTarget.files?.[0]);
						e.currentTarget.value = '';
					}}
				/>
				<Dialog.Close class="text-primary ml-auto text-sm font-medium hover:underline">
					Close
				</Dialog.Close>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
