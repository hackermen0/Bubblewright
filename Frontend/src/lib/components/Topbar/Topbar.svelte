<script lang="ts">
	import { Button, Open, historyManager } from '$lib';
	import { editorState } from '$lib/stores/Editor.svelte';
	import { shortcuts } from '$lib/stores/Shortcuts.svelte';
	import { Separator } from 'bits-ui';
	import Languages from '@lucide/svelte/icons/languages';
	import Paintbrush from '@lucide/svelte/icons/paintbrush';
	import Type from '@lucide/svelte/icons/type';
	import CheckCircle from '@lucide/svelte/icons/check-circle';
	import Save from '@lucide/svelte/icons/save';
	import FolderOpen from '@lucide/svelte/icons/folder-open';
	import Undo from '@lucide/svelte/icons/undo';
	import Redo from '@lucide/svelte/icons/redo';
	import Rocket from '@lucide/svelte/icons/rocket';
	import ScanText from '@lucide/svelte/icons/scan-text';
	import ExportDialog from '../Export/ExportDialog.svelte';

	const sections = [
		{ id: 'detection', name: 'Detection', icon: ScanText },
		{ id: 'translation', name: 'Translation', icon: Languages },
		{ id: 'redrawing', name: 'Redrawing', icon: Paintbrush },
		{ id: 'typesetting', name: 'Typesetting', icon: Type },
		{ id: 'quality', name: 'Quality Checking', icon: CheckCircle }
	];

	let isExporting = $state(false);
</script>

<div class="bg-surface px-4 py-2">
	<div class="flex items-center justify-between">
		<div class="flex items-center space-x-4">
			<div class="flex items-center space-x-2">
				<Open buttonName="Open" variant="ghost" size="sm" icon={FolderOpen}/>
				<Button variant="ghost" size="sm" icon={Save}>Save</Button>
				<Button
					variant="ghost"
					size="sm"
					icon={Rocket}
					onclick={() => (isExporting = true)}
					disabled={!editorState.activePage}
				>
					Export
				</Button>
			</div>

			<Separator.Root orientation="vertical" class="h-6 w-px shrink-0 bg-control" />

			<div class="flex items-center space-x-1">
				<Button
					variant="ghost"
					size="sm"
					icon={Undo}
					onclick={() => historyManager.undo()}
					disabled={!historyManager.canUndo}
					title={shortcuts.label('Undo', 'everywhere.undo')}
				/>
				<Button
					variant="ghost"
					size="sm"
					icon={Redo}
					onclick={() => historyManager.redo()}
					disabled={!historyManager.canRedo}
					title={shortcuts.label('Redo', 'everywhere.redo')}
				/>
			</div>

			<Separator.Root orientation="vertical" class="h-6 w-px shrink-0 bg-control" />

			<div class="flex items-center space-x-1">
				{#each sections as section}
					<Button
						variant={editorState.activeSession === section.id ? 'default' : 'ghost'}
						size="sm"
						onclick={() => editorState.setActiveSession(section.id)}
						class="flex items-center space-x-2"
						icon={section.icon}
					>
						{section.name}
					</Button>
				{/each}
			</div>
		</div>

		<div class="flex items-center space-x-3">
			{#if editorState.workspaceName}
				<a
					href={`/series?id=${editorState.series?.id}`}
					title={`${editorState.series?.name}: ${editorState.workspaceName}`}
					class="text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-full max-w-72 truncate hover:bg-primary/20"
				>
					{editorState.series?.name === editorState.workspaceName
						? editorState.workspaceName
						: `${editorState.series?.name}: ${editorState.workspaceName}`}
				</a>
			{/if}
			<a href="/" title="Back to the start screen" class="flex items-center gap-2 text-sm font-medium text-strong hover:underline"><img src="/favicon.png" alt="" class="h-6 w-6" />Bubblewright</a>
		</div>
	</div>
</div>

{#if isExporting}<ExportDialog onclose={() => (isExporting = false)} />{/if}
