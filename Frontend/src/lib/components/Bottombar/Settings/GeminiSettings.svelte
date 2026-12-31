<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Loader from '$lib/components/ui/Loader.svelte';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { Button } from '$lib';
	import {
		deleteKey,
		pageCost,
		saveKey,
		savePreferences,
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

	let newKey = $state('');
	let confirmImage = $state(false);
	let confirmDelete = $state<'saved' | 'env' | null>(null);

	let model = $derived(settings.models.find((m) => m.id === settings.model));
	// svelte-ignore state_referenced_locally
	let useCustomModel = $state(!model);
	// svelte-ignore state_referenced_locally
	let customModel = $state(model ? '' : settings.model);
	let hasKey = $derived(Boolean(settings.saved_key || settings.env_key));

	function handleSaveKey(e: SubmitEvent) {
		e.preventDefault();
		run('saving', async () => {
			const updated = await saveKey(newKey);
			newKey = '';
			return updated;
		});
	}

	function handleDelete(which: 'saved' | 'env') {
		confirmDelete = null;
		run('saving', () => deleteKey(which));
	}

	const handleTest = () => run('testing', () => testTranslator('gemini'));

	function change(changed: { model?: string; send_image?: boolean; half_price?: boolean }) {
		const { model, send_image, half_price } = settings;
		run('saving', () => savePreferences({ model, send_image, half_price, ...changed }));
	}

	function chooseModel(id: string) {
		useCustomModel = !settings.models.some((m) => m.id === id);
		change({ model: id });
	}

	function setSendImage(on: boolean) {
		confirmImage = false;
		change({ send_image: on });
	}

	const ending = (key: { ending: string }) => (key.ending ? `ends in ${key.ending}` : 'hidden');
</script>

{#snippet keyRow(which: 'saved' | 'env', text: string, canDelete: boolean)}
	<div class="flex items-center gap-2">
		<KeyRound class="h-4 w-4 shrink-0" />
		<p class="flex-1">{text}</p>
		{#if canDelete && confirmDelete !== which}
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={busy !== ''}
				onclick={() => (confirmDelete = which)}><Trash2 />Delete</Button
			>
		{/if}
	</div>
	{#if confirmDelete === which}
		<div class="border-danger-line bg-danger-soft flex flex-col gap-2 rounded-lg border p-3">
			<p>
				{#if which === 'env'}
					Delete this key from the {settings.env_key?.place} file? The rest of the file stays as it is.
				{:else}
					Delete this key from the app?{settings.env_key
						? ` The key from ${settings.env_key.place} will be used instead.`
						: ''}
				{/if}
				This can't be undone.
			</p>
			<p class="text-soft text-xs">
				The key itself keeps working. To shut it off for good, delete it in
				<a
					class="underline"
					href="https://aistudio.google.com/apikey"
					target="_blank"
					rel="noreferrer">Google AI Studio</a
				>.
			</p>
			<div class="flex gap-2">
				<Button
					type="button"
					size="sm"
					class="bg-red-700 text-white hover:bg-red-800"
					onclick={() => handleDelete(which)}>Delete key</Button
				>
				<Button type="button" size="sm" variant="outline" onclick={() => (confirmDelete = null)}
					>Cancel</Button
				>
			</div>
		</div>
	{/if}
{/snippet}

<section class="flex flex-col gap-3">
	<h4 class="font-semibold">API key</h4>
	<div class="border-primary-border flex flex-col gap-2 rounded-lg border p-3">
		{#if settings.saved_key}
			{@render keyRow('saved', `Using the key saved here (${ending(settings.saved_key)})`, true)}
			{#if settings.env_key}
				{@render keyRow(
					'env',
					`Not in use: the key from ${settings.env_key.place} (${ending(settings.env_key)})`,
					settings.env_key.can_delete
				)}
			{/if}
		{:else if settings.env_key}
			{@render keyRow(
				'env',
				`Using the key from ${settings.env_key.place} (${ending(settings.env_key)})`,
				settings.env_key.can_delete
			)}
		{:else}
			<div class="flex items-center gap-2">
				<CircleAlert class="text-warn h-4 w-4 shrink-0" />
				<p>
					{settings.key_is_unreadable
						? "The saved key can't be opened by this Windows account. Paste it again."
						: 'No key yet.'}
					<a
						class="underline"
						href="https://aistudio.google.com/apikey"
						target="_blank"
						rel="noreferrer">Get one from Google AI Studio</a
					>
				</p>
			</div>
		{/if}
	</div>
	<form class="flex gap-2" onsubmit={handleSaveKey}>
		<input
			type="password"
			bind:value={newKey}
			autocomplete="off"
			spellcheck="false"
			aria-label="New Gemini API key"
			placeholder={hasKey ? 'Paste a different key' : 'Paste your key'}
			class="border-primary-border focus:ring-accent bg-surface min-w-0 flex-1 rounded-lg border px-3 py-2 focus:ring-1 focus:outline-none"
		/>
		<Button type="submit" disabled={busy !== '' || !newKey.trim()}>Save key</Button>
		<Button type="button" variant="outline" disabled={busy !== '' || !hasKey} onclick={handleTest}>
			{#if busy === 'testing'}<Loader />{/if}
			Test key
		</Button>
	</form>
	<p class="text-muted text-xs">
		{settings.encrypts_keys
			? 'Saved keys are encrypted for your Windows account and stay on this computer, in'
			: 'Saved keys stay on this computer, unencrypted, in'}
		<span class="break-all">{settings.stored_in}</span>. They are only sent to Google, and are never
		put in chapters or exports.
		{#if settings.encrypts_keys && settings.env_key?.can_delete}
			The key in {settings.env_key.place} is not encrypted. It is safer to save it here and delete it
			there.
		{/if}
	</p>
	<p class="text-muted text-xs">
		On a paid key,
		<a
			class="underline"
			href="https://ai.google.dev/gemini-api/docs/billing"
			target="_blank"
			rel="noreferrer">set a monthly spend cap in Google AI Studio</a
		>. It limits what you can lose if a key ever gets into the wrong hands.
	</p>
</section>

<section class="flex flex-col gap-3">
	<h4 class="font-semibold">Model</h4>
	<div class="border-primary-border divide-primary-border divide-y rounded-lg border">
		{#each settings.models as option (option.id)}
			<label class="flex cursor-pointer items-center gap-3 px-3 py-2">
				<input
					type="radio"
					name="translation-model"
					class="accent-accent h-4 w-4"
					checked={!useCustomModel && settings.model === option.id}
					disabled={busy !== ''}
					onchange={() => chooseModel(option.id)}
				/>
				<span class="flex-1">
					{option.name}
					<span class="text-muted block text-xs">{option.about}</span>
				</span>
				<span class="text-muted text-right text-xs">
					{option.free_tier ? 'Has a free tier' : 'Paid keys only'}
					<span class="block">
						about {pageCost(option, settings.send_image, settings.half_price)} a page on a paid key
					</span>
				</span>
			</label>
		{/each}
		<label class="flex cursor-pointer items-center gap-3 px-3 py-2">
			<input
				type="radio"
				name="translation-model"
				class="accent-accent h-4 w-4"
				checked={useCustomModel}
				disabled={busy !== ''}
				onchange={() => (useCustomModel = true)}
			/>
			<span>Another Gemini model</span>
		</label>
		{#if useCustomModel}
			<form
				class="flex gap-2 px-3 py-2"
				onsubmit={(e) => {
					e.preventDefault();
					chooseModel(customModel);
				}}
			>
				<input
					bind:value={customModel}
					aria-label="Model ID"
					placeholder="Model ID, such as gemini-helium"
					spellcheck="false"
					class="border-primary-border focus:ring-accent bg-surface min-w-0 flex-1 rounded-lg border px-3 py-2 focus:ring-1 focus:outline-none"
				/>
				<Button
					type="submit"
					variant="outline"
					disabled={busy !== '' || !customModel.trim() || customModel === settings.model}
					>Use</Button
				>
			</form>
		{/if}
	</div>
	<p class="text-muted text-xs">
		Costs are rough and use Google's prices from {settings.prices_checked}.
		<a
			class="underline"
			href="https://aistudio.google.com/docs/pricing"
			target="_blank"
			rel="noreferrer">See current prices</a
		>
	</p>
</section>

<section class="flex flex-col gap-3">
	<label class="flex cursor-pointer items-start gap-3">
		<input
			type="checkbox"
			class="accent-accent mt-0.5 h-4 w-4 shrink-0 rounded"
			checked={settings.half_price}
			disabled={busy !== ''}
			onchange={(e) => change({ half_price: e.currentTarget.checked })}
		/>
		<span>
			<span class="font-semibold">Translate at half price, but slower</span>
			<span class="text-muted block">
				Google does the work when it has room: usually within a minute or two, sometimes up to 15.
				While you wait, you can stop or get that page at full price. You are never moved to full
				price without asking. Free keys don't have this and work as usual.
			</span>
		</span>
	</label>
</section>

<section class="flex flex-col gap-3">
	<label class="flex cursor-pointer items-start gap-3">
		<input
			type="checkbox"
			class="accent-accent mt-0.5 h-4 w-4 shrink-0 rounded"
			checked={settings.send_image || confirmImage}
			disabled={busy !== ''}
			onchange={(e) => {
				if (e.currentTarget.checked) confirmImage = true;
				else setSendImage(false);
			}}
		/>
		<span>
			<span class="font-semibold">Send the page image for better translation</span>
			<span class="text-muted block">
				Gemini can then correct misread Japanese and see what sound effects describe.
			</span>
		</span>
	</label>
	{#if settings.send_image || confirmImage}
		<div class="border-warn-line bg-warn-soft flex gap-3 rounded-lg border p-3">
			<TriangleAlert class="text-warn h-4 w-4 shrink-0" />
			<div class="flex flex-col gap-2">
				<p>
					<strong>This costs more.</strong>
					{#if model}
						On a paid key, a page costs about {pageCost(model, true, settings.half_price)} instead of
						{pageCost(model, false, settings.half_price)} with {model.name}.
					{:else}
						On a paid key, a page costs roughly two to three times as much.
					{/if}
					On a free key, it uses up your limit faster.
				</p>
				<p>
					The whole page is sent to Google. On a free key, Google may use it to improve its
					products.
				</p>
				{#if confirmImage}
					<div class="flex gap-2">
						<Button size="sm" disabled={busy !== ''} onclick={() => setSendImage(true)}
							>Send page images</Button
						>
						<Button size="sm" variant="outline" onclick={() => (confirmImage = false)}
							>Cancel</Button
						>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</section>
