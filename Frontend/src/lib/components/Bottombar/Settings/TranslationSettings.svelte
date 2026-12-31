<script lang="ts">
	import type { Component } from 'svelte';
	import { Dialog } from 'bits-ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Loader from '$lib/components/ui/Loader.svelte';
	import {
		loadSettings,
		readyTranslators,
		saveTranslators,
		type Run,
		type TestResult,
		type TranslationSettings,
		type TranslatorId
	} from '$lib/stores/TranslationSettings';
	import { translators } from '$lib/stores/Translators.svelte';
	import GeminiSettings from './GeminiSettings.svelte';
	import LocalSettings from './LocalSettings.svelte';

	interface Row {
		id: TranslatorId;
		name: string;
		about: string;
		Details: Component<{
			settings: TranslationSettings;
			busy: '' | 'saving' | 'testing';
			run: Run;
		}>;
	}

	const ROWS: Row[] = [
		{
			id: 'gemini',
			name: 'Google Gemini',
			about: 'Best English and fast. Needs a key from Google, and sends it the text of your pages.',
			Details: GeminiSettings
		},
		{
			id: 'local',
			name: 'Ollama or LM Studio',
			about:
				'Free and private, with a model on your own computer. Slower, and makes more mistakes.',
			Details: LocalSettings
		}
	];

	let busy = $state<'' | 'saving' | 'testing'>('');
	let result = $state<TestResult | null>(null);
	/** The one whose settings are shown. */
	let shown = $state<TranslatorId | null>(null);

	let settings = $derived(translators.settings);

	$effect(() => {
		if (translators.isOpen) start();
	});

	async function start() {
		shown = null;
		result = null;
		await run('saving', loadSettings);
		shown = translators.settings?.translator ?? null;
	}

	const run: Run = async (kind, action) => {
		busy = kind;
		result = null;
		try {
			const answer = await action();
			if ('ok' in answer) {
				result = answer;
				// A test may have changed what it tested
				translators.settings = await loadSettings();
			} else {
				translators.settings = await useOneThatIsReady(answer);
			}
		} catch (error) {
			const offline = error instanceof TypeError;
			result = {
				ok: false,
				message: offline
					? 'The Bubblewright server is not answering. Is it running?'
					: (error as Error).message
			};
		} finally {
			busy = '';
		}
	};

	/** Whoever sets up their first translator wants to use it. */
	async function useOneThatIsReady(updated: TranslationSettings): Promise<TranslationSettings> {
		const ready = readyTranslators(updated);
		if (!ready.length || ready.some(({ id }) => id === updated.translator)) return updated;
		return saveTranslators(updated.translators, ready[0].id);
	}

	async function pick(id: TranslatorId, on: boolean) {
		if (!settings) return;
		const { translators: before, translator } = settings;
		const picked = on ? [...before, id] : before.filter((other) => other !== id);
		await run('saving', () =>
			saveTranslators(picked, picked.includes(translator) ? translator : picked[0])
		);
		if (on) shown = id;
		else if (shown === id) shown = null;
	}

	function status(id: TranslatorId, now: TranslationSettings): string {
		if (id === 'local') return now.local.model ? now.local.name : 'No model chosen yet';
		const key = now.saved_key ?? now.env_key;
		if (!key) return 'Needs a key';
		return key.ending ? `Key ends in ${key.ending}` : 'Has a key';
	}
</script>

<Dialog.Root bind:open={translators.isOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-[105] bg-black/40" />
		<Dialog.Content
			class="bg-surface text-ink fixed top-1/2 left-1/2 z-[105] flex max-h-[90vh] w-[90vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-y-auto rounded-lg p-6 text-sm shadow-lg"
		>
			<div>
				<Dialog.Title class="text-lg font-semibold">Translators</Dialog.Title>
				<Dialog.Description class="text-muted">
					Pick one or more. You can switch between them at any time, and finished lines stay.
				</Dialog.Description>
			</div>

			{#if settings}
				{@const ready = readyTranslators(settings)}
				{#each ROWS as { id, name, about, Details } (id)}
					{@const isPicked = settings.translators.includes(id)}
					<section class="border-primary-border rounded-lg border">
						<div class="flex items-start gap-3 p-4">
							<input
								type="checkbox"
								id="translator-{id}"
								class="accent-accent mt-0.5 h-4 w-4 shrink-0 rounded"
								checked={isPicked}
								disabled={busy !== '' || (isPicked && settings.translators.length === 1)}
								onchange={(e) => {
									const isOn = e.currentTarget.checked;
									// Shows what is saved, also when saving fails
									e.currentTarget.checked = isPicked;
									pick(id, isOn);
								}}
							/>
							<div class="min-w-0 flex-1">
								<label for="translator-{id}" class="font-semibold">{name}</label>
								<p class="text-muted">{about}</p>
								{#if isPicked}
									<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
										<span class="text-soft min-w-0 break-words">{status(id, settings)}</span>
										{#if settings.translators.length > 1}
											<label class="flex items-center gap-2">
												<input
													type="radio"
													name="translator-in-use"
													class="accent-accent h-4 w-4"
													checked={settings.translator === id}
													disabled={busy !== '' || !ready.some((t) => t.id === id)}
													onchange={() =>
														run('saving', () => saveTranslators(settings.translators, id))}
												/>
												Use this one
											</label>
										{/if}
									</div>
								{/if}
							</div>
							{#if isPicked}
								<button
									type="button"
									class="hover:bg-control focus-visible:ring-primary flex shrink-0 items-center gap-1 rounded-md px-2 py-1 focus-visible:ring-2 focus-visible:outline-none"
									aria-expanded={shown === id}
									aria-label="Settings of {name}"
									onclick={() => (shown = shown === id ? null : id)}
								>
									Settings
									<ChevronDown
										class="h-4 w-4 transition-transform {shown === id ? 'rotate-180' : ''}"
									/>
								</button>
							{/if}
						</div>
						{#if isPicked && shown === id}
							<div class="border-primary-border flex flex-col gap-6 border-t p-4">
								<Details settings={settings} busy={busy} run={run} />
							</div>
						{/if}
					</section>
				{/each}
			{:else if !result}
				<Loader class="mx-auto size-6" label="Loading" />
			{/if}

			<!-- Stays in sight, so that nobody misses how a test went. -->
			<div
				class="border-line bg-surface sticky -bottom-6 -mx-6 -mb-6 flex items-start gap-4 border-t px-6 py-4"
			>
				{#if result}
					<p role="status" class="flex items-start gap-2 {result.ok ? 'text-ok' : 'text-danger'}">
						{#if result.ok}
							<CircleCheck class="mt-0.5 h-4 w-4 shrink-0" />
						{:else}
							<CircleAlert class="mt-0.5 h-4 w-4 shrink-0" />
						{/if}
						<span class="min-w-0 break-words">{result.message}</span>
					</p>
				{/if}
				<Dialog.Close class="text-primary ml-auto shrink-0 text-sm font-medium hover:underline"
					>Close</Dialog.Close
				>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
