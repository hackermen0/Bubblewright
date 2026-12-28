<script lang="ts">
	import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
	import Move from '@lucide/svelte/icons/move';
	import PenTool from '@lucide/svelte/icons/pen-tool';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { editorState } from '$lib/stores/Editor.svelte';
	import ToolButton from './ToolButton.svelte';

	let tool = $derived(editorState.activeDetectionTool);
</script>

<ToolButton
	id="detection.edit"
	icon={MousePointer2}
	hint="double-click the outline to add a point, right-click a point to delete it"
	isActive={tool === 'edit'}
	onclick={() => editorState.setDetectionTool('edit')}
/>
<ToolButton
	id="detection.drag"
	icon={Move}
	isActive={tool === 'drag'}
	onclick={() => editorState.setDetectionTool('drag')}
/>
<ToolButton
	id="detection.create"
	icon={PenTool}
	iconClass="text-ok"
	tone="ok"
	text="Bubble"
	hint="double-click to close"
	isActive={tool === 'create'}
	onclick={() => editorState.setDetectionTool('create')}
/>
<ToolButton
	id="detection.create-sfx"
	icon={PenTool}
	iconClass="text-info"
	tone="info"
	text="SFX / Text"
	hint="for everything outside bubbles, double-click to close"
	isActive={tool === 'create-sfx'}
	onclick={() => editorState.setDetectionTool('create-sfx')}
/>
<div class="bg-control-strong mx-1 h-6 w-px"></div>
<ToolButton
	id="detection.delete"
	icon={Trash2}
	tone="danger"
	isActive={tool === 'delete'}
	onclick={() => editorState.setDetectionTool('delete')}
/>
