<script lang="ts">
	import type { Component } from 'svelte';
	import type { IconProps } from '@lucide/svelte';
	import Sparkle from '@lucide/svelte/icons/sparkle';
	import { nameOf, type ShortcutId } from '$lib/shortcuts/keys';
	import { shortcuts } from '$lib/stores/Shortcuts.svelte';

	interface Props {
		/** Gives the button its name, and the keys that do the same as a click. */
		id: ShortcutId;
		icon: Component<IconProps, {}, ''>;
		/** Adds a sparkle, for tools that find out by themselves what to change. */
		isMagic?: boolean;
		/** Only for tools: whether this one is in use. */
		isActive?: boolean;
		tone?: keyof typeof TONES;
		/** Shown next to the icon. */
		text?: string;
		/** How to use it. */
		hint?: string;
		iconClass?: string;
		disabled?: boolean;
		onclick: () => void;
	}

	let {
		id,
		icon: Icon,
		isMagic = false,
		isActive,
		tone = 'accent',
		text,
		hint,
		iconClass = '',
		disabled = false,
		onclick
	}: Props = $props();

	const TONES = {
		accent: { on: 'bg-accent/15 text-accent-ink', off: 'hover:bg-well hover:text-strong' },
		ok: { on: 'bg-ok-tint text-ok', off: 'hover:bg-ok-soft hover:text-ok' },
		info: { on: 'bg-info-tint text-info', off: 'hover:bg-info-soft hover:text-info' },
		heal: { on: 'bg-heal-tint text-heal', off: 'hover:bg-heal-soft hover:text-heal' },
		danger: { on: 'bg-danger-tint text-danger', off: 'hover:bg-danger-soft hover:text-danger' }
	};

	let label = $derived(shortcuts.label(nameOf(id), id));

	function handleKey(e: KeyboardEvent) {
		if (disabled || e.repeat || !shortcuts.matches(e, id)) return;
		e.preventDefault();
		onclick();
	}
</script>

<svelte:window onkeydown={handleKey} />

<button
	type="button"
	title={hint ? `${label}: ${hint}` : label}
	aria-label={nameOf(id)}
	aria-pressed={isActive}
	disabled={disabled}
	onclick={onclick}
	class="flex cursor-pointer items-center gap-2 rounded-lg p-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:cursor-default disabled:opacity-40 {isActive
		? TONES[tone].on
		: `text-muted ${disabled ? '' : TONES[tone].off}`}"
>
	<span class="relative">
		<Icon class="h-5 w-5 {iconClass}" />
		{#if isMagic}
			<Sparkle class="absolute -top-1.5 -right-1.5 h-3 w-3 fill-current" />
		{/if}
	</span>
	{text}
</button>
