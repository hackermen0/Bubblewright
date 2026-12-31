<script>
	import '../app.css';
	import { onMount } from 'svelte';
	import { fonts } from '$lib/stores/Fonts.svelte';
	import { modelSetup } from '$lib/stores/ModelSetup.svelte';
	import { builtIn } from '$lib/stores/BuiltIn.svelte';
	import { translators } from '$lib/stores/Translators.svelte';
	import TranslationSettings from '$lib/components/Bottombar/Settings/TranslationSettings.svelte';
	import SetupScreen from '$lib/components/Setup/SetupScreen.svelte';
	import SetupNote from '$lib/components/Setup/SetupNote.svelte';
	import QuestionDialog from '$lib/components/ui/QuestionDialog.svelte';
	import Toaster from '$lib/components/ui/Toaster.svelte';

	let { children } = $props();

	onMount(() => {
		modelSetup.check();
		fonts.load();
		translators.load();
		builtIn.load(); // a download may still be going on
	});
</script>

{#if modelSetup.isNeeded && !modelSetup.inBackground}
	<SetupScreen />
{:else}
	{@render children()}
	{#if modelSetup.isNeeded}
		<SetupNote />
	{/if}
{/if}

<!-- Used from everywhere through `translators`, `toasts` and `ask`. -->
<TranslationSettings />
<QuestionDialog />
<Toaster />
