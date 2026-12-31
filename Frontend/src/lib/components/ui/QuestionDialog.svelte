<script lang="ts">
	import { AlertDialog } from 'bits-ui';
	import { questions, type Question } from '$lib/stores/Question.svelte';
	import Button from './Button.svelte';
	import ScrollArea from './ScrollArea.svelte';

	/** Kept while the window closes. */
	let question = $state<Question | null>(null);
	$effect.pre(() => {
		if (questions.open) question = questions.open;
	});

	let content = $state<HTMLElement | null>(null);

	/** Enter goes on, unless that can't be undone. */
	function chooseButton(e: Event) {
		e.preventDefault();
		const [cancel, action] = content!.querySelectorAll('button');
		(question?.isDangerous ? cancel : action).focus();
	}
</script>

<AlertDialog.Root
	bind:open={() => questions.open !== null, (isOpen) => !isOpen && questions.answer(false)}
>
	<AlertDialog.Portal>
		<AlertDialog.Overlay class="fixed inset-0 z-[107] bg-black/50" />
		<AlertDialog.Content
			bind:ref={content}
			onOpenAutoFocus={chooseButton}
			class="border-line-soft bg-surface text-ink max-h-window fixed top-1/2 left-1/2 z-[107] flex w-[90vw] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border p-6 shadow-2xl"
		>
			<AlertDialog.Title class="text-lg font-bold break-words">{question?.title}</AlertDialog.Title>
			<ScrollArea class="-mx-6 mt-3" contentClass="px-6">
				<AlertDialog.Description class="text-strong text-sm">
					{question?.text}
					{#if question?.isDangerous}
						<span class="text-danger mt-3 block font-semibold">This cannot be undone.</span>
					{/if}
				</AlertDialog.Description>
			</ScrollArea>
			<div class="mt-5 flex justify-end gap-3">
				<Button variant="outline" size="sm" type="button" onclick={() => questions.answer(false)}>
					Cancel
				</Button>
				<Button
					variant={question?.isDangerous ? 'destructive' : 'default'}
					size="sm"
					type="button"
					onclick={() => questions.answer(true)}
				>
					{question?.action}
				</Button>
			</div>
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>
