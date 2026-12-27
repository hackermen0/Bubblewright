<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { Button } from '$lib';
	import { count } from '$lib/components/Library/editedAgo';
	import { field } from '$lib/components/Library/field';
	import { choices, movePictures, NEW, NOBODY } from '$lib/series/people';
	import type { Character, Story } from '$lib/series/story';
	import { apiPicturesOf, personUrl, type PersonOnPage } from '$lib/stores/EditorApi';
	import { seriesState } from '$lib/stores/Series.svelte';

	interface Props {
		story: Story;
		character: Character;
		/** Pictures were split off into a new character. */
		onsplit: (id: string) => void;
	}

	let { story, character, onsplit }: Props = $props();

	const SHOWN = 24;

	let people = $state.raw<PersonOnPage[]>([]);
	let isAll = $state(false);
	let isMoving = $state(false);
	let error = $state('');
	const chosen = new SvelteSet<string>();
	let shown = $derived(isAll ? people : people.slice(0, SHOWN));

	async function load() {
		const id = character.id;
		try {
			// After a merge the server has to know about it first
			await seriesState.flush();
			people = (await apiPicturesOf(seriesState.id!, id)).people;
		} catch (err) {
			console.error('Failed to load the pictures of a character:', err);
		}
	}

	$effect(() => {
		// Merging brings the pictures of another character
		void character.also.length;
		void load();
	});

	function toggle(person: PersonOnPage) {
		const key = personUrl(person);
		if (!chosen.delete(key)) chosen.add(key);
	}

	async function move(e: Event & { currentTarget: HTMLSelectElement }) {
		const who = e.currentTarget.value;
		e.currentTarget.value = '';
		if (!who) return;
		isMoving = true;
		error = '';
		try {
			const moving = people.filter((p) => chosen.has(personUrl(p)));
			const added = await movePictures(moving, who);
			chosen.clear();
			if (added) onsplit(added);
			else await load();
		} catch (err) {
			console.error('Failed to move pictures:', err);
			error = 'They could not be moved. Check that the server is running, then try again.';
		}
		isMoving = false;
	}
</script>

{#if people.length}
	<h4 class="text-strong mt-5 text-sm font-semibold">On the pages</h4>
	<p class="text-muted mt-1 text-xs">
		Found {count(people.length, 'time')}. Click the pictures that show someone else.
	</p>
	<div class="mt-2 grid grid-cols-6 gap-1">
		{#each shown as person (personUrl(person))}
			{@const isChosen = chosen.has(personUrl(person))}
			<button
				class="focus-visible:ring-primary bg-well aspect-square cursor-pointer overflow-hidden rounded-md focus-visible:ring-2 focus-visible:outline-none {isChosen
					? 'ring-primary ring-2'
					: ''}"
				aria-pressed={isChosen}
				title={`Page ${person.page_id}`}
				onclick={() => toggle(person)}
			>
				<img
					src={personUrl(person)}
					alt={`Page ${person.page_id}`}
					loading="lazy"
					class="h-full w-full object-cover object-top {isChosen ? 'opacity-60' : ''}"
				/>
			</button>
		{/each}
	</div>
	{#if people.length > SHOWN}
		<Button variant="link" size="sm" class="mt-1 h-7 px-0" onclick={() => (isAll = !isAll)}>
			{isAll ? 'Show fewer' : `Show all ${people.length}`}
		</Button>
	{/if}
	{#if chosen.size}
		<select
			class="{field} mt-2 text-sm"
			aria-label="Who they are"
			disabled={isMoving}
			onchange={move}
		>
			<option value="">{chosen.size === 1 ? 'This is' : `These ${chosen.size} are`}...</option>
			{#each choices(story, character.id) as { id, name } (id)}
				<option value={id}>{name}</option>
			{/each}
			<option value={NEW}>A new character</option>
			<option value={NOBODY}>Nobody important</option>
		</select>
	{/if}
	{#if error}<p role="alert" class="text-danger mt-2 text-sm">{error}</p>{/if}
{/if}
