<script lang="ts">
	import type { Snippet } from 'svelte';
	import Loader from '$lib/components/ui/Loader.svelte';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import { Button } from '$lib';

	interface Props {
		title: string;
		/** What the button that finishes says. */
		action: string;
		/** What the button that closes says. */
		cancel?: string;
		isDangerous?: boolean;
		isWide?: boolean;
		/** For a picture to work on, which needs all the height there is. */
		isTall?: boolean;
		isReady?: boolean;
		/** Whether closing it works while the work is going on, which then has to end. */
		canStop?: boolean;
		/** Does the work. If it fails, the window stays open and says so. */
		onaction: () => Promise<void>;
		onclose: () => void;
		children: Snippet;
	}

	let {
		title,
		action,
		cancel = 'Cancel',
		isDangerous = false,
		isWide = false,
		isTall = false,
		isReady = true,
		canStop = false,
		onaction,
		onclose,
		children
	}: Props = $props();

	const id = $props.id();
	let isWorking = $state(false);
	let error = $state('');

	async function work(e: SubmitEvent) {
		e.preventDefault();
		if (!isReady || isWorking) return;
		isWorking = true;
		error = '';
		try {
			await onaction();
		} catch (err) {
			console.error(`"${action}" failed:`, err);
			error =
				err instanceof Error && err.name === 'Refused'
					? err.message
					: 'That did not work. Check that the server is running, then try again.';
		} finally {
			isWorking = false;
		}
	}

	/** The keyboard starts in the window; on Cancel if the action can't be undone. */
	function takeFocus(node: HTMLElement) {
		if (!node.contains(document.activeElement)) node.querySelector<HTMLElement>('button')?.focus();
	}
</script>

<!-- A window on top of this one marks the key as used. -->
<svelte:window
	onkeydown={(e) =>
		e.key === 'Escape' && !e.defaultPrevented && (!isWorking || canStop) && onclose()}
/>

<div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50">
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby={id}
		class="border-line-soft bg-surface text-ink flex w-[90vw] flex-col rounded-2xl border shadow-2xl {isTall
			? 'max-h-[95vh]'
			: 'max-h-window'} {isWide ? 'max-w-3xl' : 'max-w-md'}"
		use:takeFocus
	>
		<form class="flex min-h-0 flex-col py-6" onsubmit={work}>
			<h3 id={id} class="text-ink mb-3 px-6 text-lg font-bold break-words">{title}</h3>
			<!-- Only this part scrolls: the title and the buttons stay in sight. -->
			<ScrollArea contentClass="px-6 py-1">
				<fieldset disabled={isWorking}>
					{@render children()}
				</fieldset>
			</ScrollArea>
			{#if error}
				<p role="alert" class="text-danger mt-2 px-6 text-sm">{error}</p>
			{/if}
			<div class="mt-4 flex justify-end gap-3 px-6">
				<Button
					variant="outline"
					size="sm"
					type="button"
					onclick={onclose}
					disabled={isWorking && !canStop}
				>
					{isWorking && canStop ? 'Stop' : cancel}
				</Button>
				<Button
					variant={isDangerous ? 'destructive' : 'default'}
					size="sm"
					type="submit"
					disabled={!isReady || isWorking}
				>
					{#if isWorking}<Loader />{/if}
					{action}
				</Button>
			</div>
		</form>
	</div>
</div>
