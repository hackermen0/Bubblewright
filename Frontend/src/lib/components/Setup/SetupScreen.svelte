<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { Button } from '$lib';
	import ProgressBar from '$lib/components/ui/ProgressBar.svelte';
	import ScrollArea from '$lib/components/ui/ScrollArea.svelte';
	import { megabytes, modelSetup, timeLeft } from '$lib/stores/ModelSetup.svelte';

	const failed = $derived(modelSetup.status?.state === 'failed');
</script>

<div class="bg-secondary flex h-screen w-screen flex-col overflow-hidden border-2">
	<header
		class="border-primary-border bg-background-light flex h-[54px] flex-none items-center border-b-2 px-6"
	>
		<h1 class="text-primary flex items-center gap-2.5 text-base font-semibold">
			<img src="/favicon.png" alt="" class="h-7 w-7" />Bubblewright
		</h1>
	</header>

	<main class="flex min-h-0 flex-1 flex-col bg-well shadow-inner">
		<ScrollArea class="flex-1" contentClass="flex px-6 py-8">
			<div class="m-auto w-full max-w-lg">
				<h2 class="text-primary text-xl font-semibold">Setting up Bubblewright</h2>
				<p class="mt-1 text-sm text-soft">
					Downloading the models that find, read and clean the text on your pages. You only need to do
					this once.
				</p>

				<ProgressBar class="mt-8 h-3" label="Download" value={modelSetup.percent} hasStopped={failed} />
				<div class="mt-2 flex justify-between text-sm text-soft tabular-nums">
					<span>
						<span class="text-primary font-semibold">{modelSetup.percent}%</span>
						{megabytes(modelSetup.done)} of {megabytes(modelSetup.total)} MB
					</span>
					{#if !failed && modelSetup.secondsLeft !== null}
						<span>{timeLeft(modelSetup.secondsLeft)}</span>
					{/if}
				</div>

				{#if failed}
					<div role="alert" class="mt-6 rounded-md border border-danger-line bg-danger-soft p-4 text-sm">
						<p class="font-semibold text-danger">The download stopped</p>
						<p class="mt-1 text-danger">{modelSetup.status?.problem}</p>
						<p class="mt-1 text-danger">Models that are already finished are kept.</p>
					</div>
				{/if}

				<ul class="mt-6 divide-y divide-line-strong border-y border-line-strong text-sm">
					{#each modelSetup.status?.parts ?? [] as part (part.label)}
						{@const finished = part.done >= part.total}
						<li class="flex items-center justify-between gap-4 py-2.5">
							<span class={finished || part.done > 0 ? 'text-primary font-medium' : 'text-soft'}>
								{part.label}
							</span>
							<span class="flex items-center gap-1.5 text-soft tabular-nums">
								{#if finished}
									<Check class="text-primary h-4 w-4" aria-hidden="true" /> Ready
								{:else if part.done > 0}
									{megabytes(part.done)} of {megabytes(part.total)} MB
								{:else}
									{megabytes(part.total)} MB
								{/if}
							</span>
						</li>
					{/each}
				</ul>

				<div class="mt-6 flex flex-wrap items-center gap-3">
					{#if failed}
						<Button onclick={() => modelSetup.tryAgain()}>Try again</Button>
					{/if}
					<Button variant="outline" onclick={() => (modelSetup.inBackground = true)}>
						Go to my series
					</Button>
					<p class="text-xs text-soft">
						{failed
							? 'Detecting, reading and cleaning need these models.'
							: 'The download goes on. Detecting, reading and cleaning work once it is done.'}
					</p>
				</div>
			</div>
		</ScrollArea>
	</main>
</div>
