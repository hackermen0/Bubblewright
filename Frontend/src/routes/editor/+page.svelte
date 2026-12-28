<script lang="ts">
	import { BACKEND_URL } from '$lib/config';
	import { Filmstrip, Topbar, Bottombar, Canvas, RSidebar, historyManager } from '$lib';
	import { editorState } from '$lib';
	import { shortcuts } from '$lib/stores/Shortcuts.svelte';
	import { onMount } from 'svelte';
	import { toasts } from '$lib/stores/Toasts.svelte';

	onMount(openLastChapter);

	async function openLastChapter() {
		if (editorState.workspaceId) return;

		const savedWorkspaceId = localStorage.getItem('active_manga_workspace_id');
		if (!savedWorkspaceId) return;

		console.log(`Found active session: ${savedWorkspaceId}. Restoring...`);

		try {
			const response = await fetch(`${BACKEND_URL}/api/workspace/${savedWorkspaceId}`);
			if (!response.ok) {
				if (response.status === 404) {
					localStorage.removeItem('active_manga_workspace_id');
					toasts.info('The chapter you had open last is no longer there.');
					return;
				}
				throw new Error("Could not find saved workspace on server.");
			}

			const result = await response.json();
			if (result.status === 'success') {
				editorState.initWorkspace(result.workspace);
			}
		} catch (err) {
			console.error("Failed to automatically rehydrate layout workspace state:", err);
			toasts.error('Your last chapter could not be opened. Check that the server is running, then try again.', {
				action: { label: 'Try again', run: openLastChapter }
			});
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		const isUndo = shortcuts.matches(e, 'everywhere.undo');
		if (!isUndo && !shortcuts.matches(e, 'everywhere.redo')) return;
		e.preventDefault();
		if (isUndo) historyManager.undo();
		else historyManager.redo();
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

<div class="bg-secondary flex h-screen w-screen flex-col overflow-hidden border-2">
	
	<div class="border-primary-border bg-background-light flex-none border-b-2">
		<Topbar />
	</div>

	<div class="flex flex-1 flex-row overflow-hidden">
		
		<div class="bg-background-light border-primary-border flex-none w-[279px] overflow-y-auto border-r-2">
			<Filmstrip/>
		</div>

		<div class="flex-1 relative bg-sunken overflow-hidden">
			<Canvas />
		</div>

		<div class="bg-background-light border-primary-border flex-none w-[400px] overflow-y-auto border-l-2">
			<RSidebar/>
		</div>
	</div>

	<div class="bg-background-light border-primary-border flex-none h-[4rem] w-full flex-row items-center justify-center border-t-2">
		<Bottombar />
	</div>
</div>