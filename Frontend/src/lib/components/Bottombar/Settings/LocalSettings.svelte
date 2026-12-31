<script lang="ts">
	import { onMount } from 'svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { Button } from '$lib';
	import { field } from '$lib/components/Library/field';
	import Loader from '$lib/components/ui/Loader.svelte';
	import {
		findServers,
		saveLocal,
		testTranslator,
		type LocalModel,
		type LocalServer,
		type Run,
		type TranslationSettings
	} from '$lib/stores/TranslationSettings';

	interface Props {
		settings: TranslationSettings;
		busy: '' | 'saving' | 'testing';
		run: Run;
	}

	let { settings, busy, run }: Props = $props();

	let servers = $state<LocalServer[]>([]);
	let isLooking = $state(true);
	let typed = $state('');
	let problem = $state('');

	let local = $derived(settings.local);
	let server = $derived(servers.find(({ address }) => address === local.address));
	let model = $derived(server?.models.find(({ id }) => id === local.model));
	let host = $derived(local.address.replace(/^https?:\/\//, ''));
	let isElsewhere = $derived(server ? !server.on_this_computer : false);

	onMount(look);

	/** Looks in the usual places on this computer, and where the chosen model was. */
	async function look() {
		isLooking = true;
		problem = '';
		try {
			const found = await findServers();
			if (local.address && !found.some(({ address }) => address === local.address)) {
				// It may be switched off, which the list then says
				found.push(...(await findServers(local.address).catch(() => [])));
			}
			servers = found;
		} catch (error) {
			problem = message(error);
		}
		isLooking = false;
	}

	async function lookElsewhere() {
		isLooking = true;
		problem = '';
		try {
			const [found] = await findServers(typed);
			servers = [...servers.filter(({ address }) => address !== found.address), found];
			if (!found.models.length) problem = `${found.name} answers there, but has no models yet.`;
			typed = '';
		} catch (error) {
			problem = message(error);
		}
		isLooking = false;
	}

	const message = (error: unknown) =>
		error instanceof TypeError
			? 'The Bubblewright server is not answering. Is it running?'
			: (error as Error).message;

	const key = (address: string, id: string) => `${address} ${id}`;

	function choose(chosen: string) {
		for (const { address, models } of servers) {
			const found = models.find(({ id }) => key(address, id) === chosen);
			if (!found) continue;
			const send_image = local.send_image && found.sees_images === true;
			run('saving', () => saveLocal({ address, model: found.id, send_image }));
		}
	}

	function setSendImage(send_image: boolean) {
		const choice = { address: local.address, model: local.model };
		if (!send_image || model?.sees_images) {
			run('saving', () => saveLocal({ ...choice, send_image }));
			return;
		}
		// Nobody says whether this model can see, so a picture with a word in it shows that
		run('testing', async () => {
			await saveLocal({ ...choice, send_image: true });
			const result = await testTranslator('local');
			if (!result.ok) await saveLocal({ ...choice, send_image: false });
			return result;
		});
	}

	const about = ({ sees_images, in_the_cloud }: LocalModel) =>
		[
			sees_images === null ? '' : sees_images ? 'sees images' : 'text only',
			in_the_cloud ? 'not on your computer' : ''
		]
			.filter(Boolean)
			.join(', ');
</script>

{#snippet warning(text: string)}
	<p class="border-warn-line bg-warn-soft flex gap-3 rounded-lg border p-3">
		<TriangleAlert class="text-warn h-4 w-4 shrink-0" />
		<span>{text}</span>
	</p>
{/snippet}

<section class="flex flex-col gap-3">
	<div class="flex items-center justify-between gap-3">
		<h4 class="font-semibold">Model</h4>
		<Button
			type="button"
			variant="ghost"
			size="sm"
			class="h-7 px-2 text-xs"
			disabled={isLooking}
			onclick={look}
		>
			{#if isLooking}<Loader />Looking...{:else}<RefreshCw />Look again{/if}
		</Button>
	</div>

	{#if servers.some(({ models }) => models.length) || local.model}
		<div class="flex gap-2">
			<select
				class="{field} min-w-0 flex-1 text-sm"
				aria-label="Local model"
				value={local.model ? key(local.address, local.model) : ''}
				disabled={busy !== '' || isLooking}
				onchange={(e) => choose(e.currentTarget.value)}
			>
				{#if !local.model}
					<option value="" disabled>Choose a model</option>
				{:else if !model}
					<option value={key(local.address, local.model)}>
						{local.name} ({isLooking ? 'looking for it' : 'not found right now'})
					</option>
				{/if}
				{#each servers as { name, address, on_this_computer, models } (address)}
					<optgroup label={on_this_computer ? name : `${name} at ${address}`}>
						{#each models as option (option.id)}
							<option value={key(address, option.id)}>
								{option.name}{about(option) && ` (${about(option)})`}
							</option>
						{/each}
					</optgroup>
				{/each}
			</select>
			<Button
				type="button"
				variant="outline"
				disabled={busy !== '' || !local.model}
				onclick={() => run('testing', () => testTranslator('local'))}
			>
				{#if busy === 'testing'}<Loader />{/if}
				Test
			</Button>
		</div>
	{:else if !isLooking}
		<p class="border-primary-border rounded-lg border p-3">
			{servers.length
				? `${servers.map(({ name }) => name).join(' and ')} is running, but has no models yet.`
				: 'Neither Ollama nor LM Studio is running on this computer.'}
			Get
			<a class="underline" href="https://ollama.com/download" target="_blank" rel="noreferrer"
				>Ollama</a
			>
			or
			<a class="underline" href="https://lmstudio.ai/download" target="_blank" rel="noreferrer"
				>LM Studio</a
			>, download a model there, then look again.
		</p>
	{/if}
	<p class="text-muted text-xs">
		In our tests, Gemma 4 12B was the best model for most computers. It needs about 9 GB of free
		memory. In Ollama it is called
		<span class="text-soft font-medium">gemma4:12b-it-qat</span>, in LM Studio
		<span class="text-soft font-medium">google/gemma-4-12b</span>.
	</p>

	{#if model?.in_the_cloud}
		{@render warning(
			`${model.name} runs on servers of ${server?.name}, not on your computer. The text of your pages is sent there.`
		)}
	{:else if isElsewhere}
		{@render warning(`The text of your pages is sent to ${host}, the computer you chose.`)}
	{/if}

	<form
		class="flex flex-col gap-1.5"
		onsubmit={(e) => {
			e.preventDefault();
			lookElsewhere();
		}}
	>
		<label for="local-address">On another computer, or at another address</label>
		<div class="flex gap-2">
			<input
				id="local-address"
				bind:value={typed}
				spellcheck="false"
				autocomplete="off"
				placeholder="Such as 192.168.1.20:11434"
				class="{field} min-w-0 flex-1 text-sm"
			/>
			<Button type="submit" variant="outline" disabled={isLooking || !typed.trim()}>
				Look there
			</Button>
		</div>
	</form>
	{#if problem}<p role="alert" class="text-danger">{problem}</p>{/if}
</section>

{#if local.model}
	<section class="flex flex-col gap-3">
		<label class="flex items-start gap-3 {model?.sees_images === false ? '' : 'cursor-pointer'}">
			<input
				type="checkbox"
				class="accent-accent mt-0.5 h-4 w-4 shrink-0 rounded"
				checked={local.send_image}
				disabled={busy !== '' || (!local.send_image && (!model || model.sees_images === false))}
				onchange={(e) => {
					const isOn = e.currentTarget.checked;
					// Shows what is saved, also when the model turns out not to see
					e.currentTarget.checked = local.send_image;
					setSendImage(isOn);
				}}
			/>
			<span>
				<span class="font-semibold">Let it see the page</span>
				<span class="text-muted block">
					It can then correct some misread Japanese and see what sound effects describe, but takes
					about twice as long.
				</span>
			</span>
		</label>
		{#if model?.sees_images === false}
			{@render warning(
				`${model.name} can't see images. It translates only the text that was read, so misread Japanese stays wrong, and sound effects suffer most. For better results, pick a model that sees images.`
			)}
		{:else if model && model.sees_images === null && !local.send_image}
			<p class="text-muted text-xs">
				{server?.name} doesn't say whether this model can see images. Switching this on tries it with
				a small picture first.
			</p>
		{/if}
	</section>
{/if}
