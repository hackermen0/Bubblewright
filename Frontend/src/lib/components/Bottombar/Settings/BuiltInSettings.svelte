<script lang="ts">
	import { onMount } from 'svelte';
	import Download from '@lucide/svelte/icons/download';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '$lib';
	import { field } from '$lib/components/Library/field';
	import Loader from '$lib/components/ui/Loader.svelte';
	import ProgressBar from '$lib/components/ui/ProgressBar.svelte';
	import {
		builtIn,
		size,
		type BuiltInModel,
		type Download as Progress
	} from '$lib/stores/BuiltIn.svelte';
	import { timeLeft } from '$lib/stores/ModelSetup.svelte';
	import { ask } from '$lib/stores/Question.svelte';
	import {
		loadSettings,
		saveBuiltIn,
		testTranslator,
		type Run,
		type TranslationSettings
	} from '$lib/stores/TranslationSettings';

	interface Props {
		settings: TranslationSettings;
		busy: '' | 'saving' | 'testing';
		run: Run;
	}

	let { settings, busy, run }: Props = $props();

	const OWN = 'own';

	let info = $derived(builtIn.info);
	let chosen = $derived(settings.built_in);
	// svelte-ignore state_referenced_locally
	let wantsOwn = $state(chosen.model === OWN);
	// svelte-ignore state_referenced_locally
	let file = $state(chosen.file);
	let canSee = $derived(chosen.model !== OWN || Boolean(info?.own?.sees_images));

	onMount(() => builtIn.load());

	function choose(model: string, send_image = chosen.send_image) {
		wantsOwn = model === OWN;
		return run('saving', () => saveBuiltIn({ model, file: chosen.file, send_image }));
	}

	function useOwn(e: SubmitEvent) {
		e.preventDefault();
		run('saving', async () => {
			const updated = await saveBuiltIn({
				model: OWN,
				file,
				send_image: chosen.send_image
			});
			file = updated.built_in.file;
			// The program that runs it may still be missing
			await builtIn.download(OWN);
			return updated;
		});
	}

	async function remove({ id, name, done }: BuiltInModel) {
		const isSure = await ask({
			title: `Delete ${name}?`,
			text: `This frees ${size(done)}. You can download it again later.`,
			action: 'Delete model'
		});
		if (!isSure) return;
		run('saving', async () => {
			await builtIn.remove(id);
			return loadSettings();
		});
	}

	const start = (id: string) => run('saving', () => builtIn.download(id));
	const stop = (id: string) => run('saving', () => builtIn.stop(id));
</script>

{#snippet progress(id: string, name: string, now: Progress)}
	{#if now.state === 'downloading' || now.state === 'checking'}
		{@const seconds = builtIn.secondsLeft(now.total)}
		<div class="flex items-center gap-3">
			<div class="flex min-w-0 flex-1 flex-col gap-1.5">
				<ProgressBar label="Downloading {name}" value={now.done} max={now.total} />
				<p class="text-muted text-xs tabular-nums">
					{#if now.state === 'checking'}
						Checking the file...
					{:else}
						{size(now.done)} of {size(now.total)}{seconds === null ? '' : `. ${timeLeft(seconds)}`}
					{/if}
				</p>
			</div>
			<Button type="button" size="sm" variant="outline" onclick={() => stop(id)}>Stop</Button>
		</div>
	{:else if now.state === 'failed'}
		<p role="alert" class="text-danger text-xs">{now.problem}</p>
	{/if}
{/snippet}

{#if !info}
	<Loader class="mx-auto size-6" label="Loading" />
{:else if !info.works_here}
	<p>
		There is no built-in translator for this kind of computer yet. You can use Ollama or LM Studio
		instead.
	</p>
{:else}
	<section class="flex flex-col gap-3">
		<div>
			<h4 class="font-semibold">Model</h4>
			<p class="text-muted">
				Larger models translate better, but are slower and need more memory while they work.
				{#if info.memory}
					This computer has {size(info.memory.total)}, and {size(info.memory.free)} of it is free now.
				{/if}
			</p>
		</div>
		<div class="border-primary-border divide-primary-border divide-y rounded-lg border">
			{#each info.models as model (model.id)}
				{@const isReady = model.state === 'ready'}
				<div class="flex flex-col gap-2 px-3 py-2.5">
					<div class="flex items-center gap-3">
						<input
							type="radio"
							id="built-in-{model.id}"
							name="built-in-model"
							class="accent-accent h-4 w-4 shrink-0"
							checked={!wantsOwn && isReady && chosen.model === model.id}
							disabled={busy !== '' || !isReady}
							onchange={() => choose(model.id)}
						/>
						<label for="built-in-{model.id}" class="min-w-0 flex-1">
							{model.name}
							<span class="text-muted block text-xs">
								{model.about}. {size(model.total)}, needs about {Math.round(model.memory / 1e9)} GB of
								memory.{model.is_tested ? '' : ' Not tested by us.'}
							</span>
							{#if info.memory && info.memory.total < model.memory}
								<span class="text-warn block text-xs">
									That is more than this computer has, so it needs a graphics card with enough
									memory.
								</span>
							{/if}
						</label>
						{#if model.state === 'missing' || model.state === 'failed'}
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={busy !== '' || builtIn.isDownloading}
								onclick={() => start(model.id)}
							>
								<Download />{model.state === 'failed'
									? 'Try again'
									: model.done > 1e8
										? 'Go on'
										: 'Download'}
							</Button>
						{/if}
						{#if isReady || (model.done > 1e8 && !builtIn.isDownloading)}
							<Button
								type="button"
								size="icon"
								variant="ghost"
								class="h-8 w-8"
								title="Delete {model.name}"
								disabled={busy !== ''}
								onclick={() => remove(model)}><Trash2 /></Button
							>
						{/if}
					</div>
					{@render progress(model.id, model.name, model)}
				</div>
			{/each}
			<div class="flex flex-col gap-2 px-3 py-2.5">
				<label class="flex items-center gap-3">
					<input
						type="radio"
						name="built-in-model"
						class="accent-accent h-4 w-4 shrink-0"
						checked={wantsOwn}
						disabled={busy !== ''}
						onchange={() => (chosen.file ? choose(OWN) : (wantsOwn = true))}
					/>
					<span>
						A model file you already have
						<span class="text-muted block text-xs">Any model for llama.cpp, ending in .gguf.</span>
					</span>
				</label>
				{#if wantsOwn}
					<form class="flex gap-2" onsubmit={useOwn}>
						<input
							bind:value={file}
							aria-label="Path of the model file"
							placeholder="The whole path of the file"
							spellcheck="false"
							autocomplete="off"
							class="{field} min-w-0 flex-1 text-sm"
						/>
						<Button
							type="submit"
							variant="outline"
							disabled={busy !== '' ||
								builtIn.isDownloading ||
								!file.trim() ||
								(file === chosen.file && chosen.is_ready)}>Use</Button
						>
					</form>
					{#if info.own}{@render progress(OWN, 'what runs it', info.own)}{/if}
				{/if}
			</div>
		</div>
		<p class="text-muted text-xs">
			Memory is only used while it works, and is free again 5 minutes later. Models are kept in
			<span class="break-all">{info.folder}</span>.
		</p>
	</section>

	{#if chosen.is_ready}
		<section class="flex items-start gap-3">
			<label class="flex flex-1 items-start gap-3">
				<input
					type="checkbox"
					class="accent-accent mt-0.5 h-4 w-4 shrink-0 rounded"
					checked={chosen.sees_page}
					disabled={busy !== '' || !canSee}
					onchange={(e) => {
						const isOn = e.currentTarget.checked;
						// Shows what is saved, also when saving fails
						e.currentTarget.checked = chosen.sees_page;
						choose(chosen.model, isOn);
					}}
				/>
				<span>
					<span class="font-semibold">Let it see the page</span>
					<span class="text-muted block">
						It can then correct some misread Japanese and see what sound effects describe, but takes
						about twice as long.
						{#if !canSee}
							For this, your model needs its image part: a file with "mmproj" in its name, as the
							only one in the same folder.
						{/if}
					</span>
				</span>
			</label>
			<Button
				type="button"
				variant="outline"
				disabled={busy !== ''}
				onclick={() => run('testing', () => testTranslator('built_in'))}
			>
				{#if busy === 'testing'}<Loader />{/if}
				Test
			</Button>
		</section>
	{/if}
{/if}
