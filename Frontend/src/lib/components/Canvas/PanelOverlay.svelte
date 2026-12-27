<!-- Changes the panels while they are edited. Otherwise shows which layer the mouse points at. -->
<script lang="ts">
	import { editorState, historyManager, layers } from '$lib';
	import { addPoint, removePoint } from '$lib/export/outline';
	import { centreOf } from '$lib/export/textLayout';
	import { isPanelShape } from '$lib/layers/panels';
	import type { MangaPanel, Point } from '$lib/stores/EditorTypes';
	import type { PageSnapshot } from '$lib/stores/History.svelte';

	let { width, height }: { width: number; height: number } = $props();

	let svg: SVGSVGElement;
	let shownWidth = $state(0);
	/** Page pixels in one pixel of the screen, so that handles stay as large at every zoom. */
	let pixel = $derived(width / (shownWidth || width));

	let panels = $derived(editorState.activePage?.panels ?? []);
	let active = $derived(panels.find((p) => p.id === layers.activePanelId));
	let tool = $derived(layers.panelTool);

	/** Points of a panel on the move, and where they and the mouse were at the start. */
	let moving: { panel: MangaPanel; moved: number[]; before: Point[]; from: Point } | null = null;
	let snapshot: PageSnapshot | null = null;
	/** The corner to corner line of a new panel, or the line of a cut. */
	let line = $state<[Point, Point] | null>(null);

	let pointedAt = $derived.by(() => {
		const node = layers.pointedAt ? layers.nodes.get(layers.pointedAt) : undefined;
		if (!node) return null;
		if (node.kind === 'panel') return panels.find((p) => p.id === node.id)?.points;
		return editorState.activePage?.bubbles.find((b) => b.id === node.id)?.points;
	});

	const corners = (points: Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

	function placeOf(e: MouseEvent): Point {
		const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(
			svg.getScreenCTM()!.inverse()
		);
		return { x: Math.min(Math.max(x, 0), width), y: Math.min(Math.max(y, 0), height) };
	}

	const rectangle = ([a, b]: [Point, Point]): Point[] => [
		{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
		{ x: Math.max(a.x, b.x), y: Math.min(a.y, b.y) },
		{ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
		{ x: Math.min(a.x, b.x), y: Math.max(a.y, b.y) }
	];

	function start(e: PointerEvent) {
		if (e.button !== 0) return;
		if (tool === 'edit') layers.activePanelId = null;
		if (tool !== 'draw' && tool !== 'cut') return;
		svg.setPointerCapture(e.pointerId);
		line = [placeOf(e), placeOf(e)];
	}

	function startOnPanel(e: PointerEvent, panel: MangaPanel, moved?: number[]) {
		if (e.button !== 0 || tool === 'draw' || tool === 'cut') return;
		e.stopPropagation();
		if (tool === 'delete') {
			if (!layers.isLocked(`panel-${panel.id}`)) layers.deletePanel(panel.id);
			return;
		}
		// The first click only selects, so that panels aren't moved by accident.
		const wasActive = layers.activePanelId === panel.id;
		layers.activePanelId = panel.id;
		if (!wasActive || layers.isLocked(`panel-${panel.id}`)) return;
		svg.setPointerCapture(e.pointerId);
		snapshot = historyManager.captureSnapshot(editorState.activePageId!);
		moving = {
			panel,
			moved: moved ?? panel.points.map((_, i) => i),
			before: panel.points.map((p) => ({ x: p.x, y: p.y })),
			from: placeOf(e)
		};
	}

	function move(e: PointerEvent) {
		const at = placeOf(e);
		if (line) line = [line[0], at];
		if (!moving) return;
		const { panel, moved, before, from } = moving;
		const within = (d: number, side: 'x' | 'y', size: number) => {
			const places = moved.map((i) => before[i][side]);
			return Math.min(Math.max(d, -Math.min(...places)), size - Math.max(...places));
		};
		const dx = within(at.x - from.x, 'x', width);
		const dy = within(at.y - from.y, 'y', height);
		for (const i of moved) panel.points[i] = { x: before[i].x + dx, y: before[i].y + dy };
	}

	function end() {
		if (moving) {
			moving = null;
			if (snapshot) historyManager.recordSnapshotChange(snapshot.pageId, snapshot);
			snapshot = null;
			layers.save();
		}
		if (!line) return;
		const drawn: [Point, Point] = line;
		line = null;
		if (tool === 'cut') {
			layers.cutPanels(...straightened(drawn));
		} else if (isPanelShape(rectangle(drawn))) {
			layers.addPanel(rectangle(drawn));
			layers.panelTool = 'edit';
		}
	}

	/** Gutters are mostly level or upright, which a hand never quite is. */
	function straightened([a, b]: [Point, Point]): [Point, Point] {
		const [dx, dy] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
		if (dy < 0.05 * dx)
			return [
				{ x: a.x, y: (a.y + b.y) / 2 },
				{ x: b.x, y: (a.y + b.y) / 2 }
			];
		if (dx < 0.05 * dy)
			return [
				{ x: (a.x + b.x) / 2, y: a.y },
				{ x: (a.x + b.x) / 2, y: b.y }
			];
		return [a, b];
	}

	/** Corners are added and taken out the same way as those of bubbles. */
	function changeCorners(change: (panel: MangaPanel) => boolean) {
		if (!active || layers.isLocked(`panel-${active.id}`)) return;
		const before = historyManager.captureSnapshot(editorState.activePageId!);
		if (!change(active) || !before) return;
		historyManager.recordSnapshotChange(before.pageId, before);
		layers.save();
	}

	function handleKey(e: KeyboardEvent) {
		if (!layers.isEditingPanels || (e.target as HTMLElement).matches?.('input, textarea')) return;
		if (e.key === 'Escape') layers.isEditingPanels = false;
		if ((e.key === 'Delete' || e.key === 'Backspace') && active) {
			if (!layers.isLocked(`panel-${active.id}`)) layers.deletePanel(active.id);
		}
	}
</script>

<svelte:window onkeydown={handleKey} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svg
	bind:this={svg}
	bind:clientWidth={shownWidth}
	viewBox="0 0 {width} {height}"
	class="absolute top-0 left-0 z-50 h-full w-full {layers.isEditingPanels
		? tool === 'draw' || tool === 'cut'
			? 'cursor-crosshair'
			: 'cursor-default'
		: 'pointer-events-none'}"
	onpointerdown={start}
	onpointermove={move}
	onpointerup={end}
	onpointercancel={end}
	ondblclick={(e) =>
		tool === 'edit' && changeCorners((panel) => addPoint(panel, placeOf(e), 10 * pixel))}
>
	{#if pointedAt}
		<polygon
			points={corners(pointedAt)}
			class="fill-accent/20 stroke-accent"
			stroke-width={2 * pixel}
		></polygon>
	{/if}

	{#if layers.isEditingPanels}
		{#each panels as panel, i (panel.id)}
			{@const isActive = panel === active}
			{@const middle = centreOf(panel.points)}
			<polygon
				points={corners(panel.points)}
				class={[
					'stroke-blue-600',
					isActive ? 'fill-blue-500/25' : 'fill-blue-500/10',
					tool === 'edit' && (isActive ? 'cursor-move' : 'cursor-pointer hover:fill-blue-500/20'),
					tool === 'delete' && 'cursor-pointer hover:fill-red-500/30 hover:stroke-red-500'
				]}
				stroke-width={(isActive ? 3 : 2) * pixel}
				onpointerdown={(e) => startOnPanel(e, panel)}
			></polygon>
			<g class="pointer-events-none">
				<circle cx={middle.x} cy={middle.y} r={14 * pixel} class="fill-blue-600"></circle>
				<text
					x={middle.x}
					y={middle.y}
					text-anchor="middle"
					dominant-baseline="central"
					font-size={15 * pixel}
					font-weight="700"
					fill="white">{i + 1}</text
				>
			</g>
		{/each}

		{#if active && tool === 'edit' && !layers.isLocked(`panel-${active.id}`)}
			{#each active.points as a, i}
				{@const next = (i + 1) % active.points.length}
				{@const b = active.points[next]}
				<rect
					x={(a.x + b.x) / 2 - 5 * pixel}
					y={(a.y + b.y) / 2 - 5 * pixel}
					width={10 * pixel}
					height={10 * pixel}
					fill="white"
					class="cursor-move stroke-blue-600"
					stroke-width={2 * pixel}
					onpointerdown={(e) => startOnPanel(e, active, [i, next])}
				></rect>
			{/each}
			{#each active.points as point, i}
				<circle
					cx={point.x}
					cy={point.y}
					r={6 * pixel}
					fill="white"
					class="cursor-crosshair stroke-blue-600"
					stroke-width={2 * pixel}
					onpointerdown={(e) => startOnPanel(e, active, [i])}
					oncontextmenu={() => changeCorners((panel) => removePoint(panel, i))}
				></circle>
			{/each}
		{/if}

		{#if line && tool === 'draw'}
			<polygon
				points={corners(rectangle(line))}
				class="fill-blue-500/20 stroke-blue-600"
				stroke-width={2 * pixel}
			></polygon>
		{:else if line}
			{@const [a, b] = straightened(line)}
			<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="stroke-red-500" stroke-width={3 * pixel}
			></line>
		{/if}
	{/if}
</svg>
