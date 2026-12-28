<script lang="ts">
	import Upload from '@lucide/svelte/icons/upload';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '$lib';
	import { zoomState, editorState, layers } from '$lib';
	import { Open } from '$lib';
	import { tick, untrack } from 'svelte';
	import BubbleOverlay from './BubbleOverlay.svelte';
	import DetectionToolbar from './Toolbar/DetectionToolbar.svelte';
	import RedrawingOverlay from './RedrawingOverlay.svelte';
	import RedrawingCanvasOverlay from './RedrawingCanvasOverlay.svelte';
	import RedrawingToolbar from './Toolbar/RedrawingToolbar.svelte';
	import TypesettingOverlay from './TypesettingOverlay.svelte';
	import TypesettingToolbar from './Toolbar/TypesettingToolbar.svelte';
	import QualityOverlay from './QualityOverlay.svelte';
	import PageLayers from './PageLayers.svelte';
	import PanelOverlay from './PanelOverlay.svelte';
	import PanelToolbar from './Toolbar/PanelToolbar.svelte';
	import { BACKEND_URL } from '$lib/config';
	import { exportComparison } from '$lib/export/exportPages';

	let page = $derived(editorState.activePage);

	let scrollContainer: HTMLDivElement | undefined = $state();
	let containerWidth = $state(0);
	let containerHeight = $state(0);
	let pageElement: HTMLDivElement | undefined = $state();
	let isPanning = false;
	let panned = 0; // px since the button went down
	let wheelPoint: { x: number; y: number } | null = null;

	$effect(() => {
		const opened = page;
		if (!opened || opened.size) return;
		const img = new Image();
		img.onload = () => (opened.size = { width: img.naturalWidth, height: img.naturalHeight });
		img.src = `${BACKEND_URL}${opened.originalUrl}`;
	});

	let canvasDimensions = $derived(page?.size ?? { width: 0, height: 0 });

	/** Cleaning and what follows are done on the cleaned page. */
	let showsCleaned = $derived(['redrawing', 'typesetting'].includes(editorState.activeSession));

	let baseScale = $derived.by(() => {
		if (
			canvasDimensions.width === 0 ||
			canvasDimensions.height === 0 ||
			containerWidth === 0 ||
			containerHeight === 0
		)
			return 1;

		const widthRatio = (containerWidth - 40) / canvasDimensions.width;
		const heightRatio = (containerHeight - 40) / canvasDimensions.height;

		const fitScale = Math.min(widthRatio, heightRatio);
		return Math.min(fitScale, 1);
	});

	let displayWidth = $derived(canvasDimensions.width * baseScale * (zoomState.zoomLevel / 100));
	let displayHeight = $derived(canvasDimensions.height * baseScale * (zoomState.zoomLevel / 100));

	let Toolbar = $derived.by(() => {
		if (layers.isEditingPanels) return PanelToolbar;
		if (editorState.activeSession === 'detection') return DetectionToolbar;
		if (editorState.activeSession === 'redrawing') return RedrawingToolbar;
		if (editorState.activeSession === 'typesetting') return TypesettingToolbar;
		return null;
	});

	/** Room under a page that is zoomed in, so that its end can be scrolled out from behind the tools. */
	const TOOLBAR_ROOM = 96;
	let needsRoom = $derived(
		Toolbar !== null &&
			zoomState.zoomLevel > 100 &&
			displayHeight > containerHeight - 2 * TOOLBAR_ROOM
	);

	// Caught before the overlays see it, so dragging the page never edits it.
	function handlePointerDown(e: PointerEvent) {
		if (e.button === 2 || e.button === 1) {
			isPanning = true;
			panned = 0;
			e.stopPropagation();
		}
	}

	function handleMouseDown(e: MouseEvent) {
		// Keep the browser's own middle-button scrolling out of the way.
		if (e.button === 1) e.preventDefault();
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isPanning || !scrollContainer) return;
		panned += Math.abs(e.movementX) + Math.abs(e.movementY);
		scrollContainer.scrollLeft -= e.movementX;
		scrollContainer.scrollTop -= e.movementY;
	}

	function handleMouseUp() {
		isPanning = false;
	}

	function handleMouseWheel(e: WheelEvent) {
		e.preventDefault(); // the wheel zooms; it must not scroll as well
		if (e.deltaY === 0) return;
		wheelPoint = { x: e.clientX, y: e.clientY };
		if (e.deltaY < 0) {
			zoomState.zoomIn(5);
		} else {
			zoomState.zoomOut(5);
		}
	}

	// Zooming keeps the point under the mouse in place, or the middle of the
	// view when it comes from the zoom buttons.
	$effect.pre(() => {
		zoomState.zoomLevel;
		untrack(() => {
			const container = scrollContainer;
			const page = pageElement;
			if (!container || !page) return;

			const view = container.getBoundingClientRect();
			const point = wheelPoint ?? {
				x: view.left + view.width / 2,
				y: view.top + view.height / 2
			};
			wheelPoint = null;
			const before = page.getBoundingClientRect();
			const anchorX = (point.x - before.left) / before.width;
			const anchorY = (point.y - before.top) / before.height;

			tick().then(() => {
				const after = page.getBoundingClientRect();
				container.scrollLeft += after.left + anchorX * after.width - point.x;
				container.scrollTop += after.top + anchorY * after.height - point.y;
			});
		});
	});

	// Caught first as well: a right click may mean something to an overlay, but the end of
	// dragging the page doesn't.
	function handleContextMenu(e: MouseEvent) {
		e.preventDefault();
		if (panned > 4) e.stopPropagation();
	}

	async function exportCompositedPage() {
		const activePage = editorState.activePage;
		if (!activePage) return;

		try {
			await exportComparison(
				editorState.workspaceId,
				activePage,
				editorState.qcMode === 'onion'
					? { mode: 'onion', blendPercent: editorState.qcBlendValue }
					: { mode: 'split', splitPercent: editorState.qcSplitPercentage }
			);
		} catch (error) {
			console.error('Single page export failed:', error);
			alert('Export failed: ' + error);
		}
	}

	$effect(() => {
		editorState.exportHandler = exportCompositedPage;
		return () => {
			if (editorState.exportHandler === exportCompositedPage) {
				editorState.exportHandler = null;
			}
		};
	});
</script>

<svelte:window onmousemove={handleMouseMove} onmouseup={handleMouseUp} />

<div class="bg-secondary flex h-full w-full flex-col overflow-hidden">
	{#if page}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={scrollContainer}
			bind:clientWidth={containerWidth}
			bind:clientHeight={containerHeight}
			class="relative flex h-full w-full flex-1 cursor-grab overflow-auto active:cursor-grabbing"
			style:padding-bottom="{needsRoom ? TOOLBAR_ROOM : 0}px"
			onpointerdowncapture={handlePointerDown}
			onmousedown={handleMouseDown}
			oncontextmenucapture={handleContextMenu}
			onwheel={handleMouseWheel}
		>
			<div
				bind:this={pageElement}
				class="relative m-auto flex-shrink-0 bg-white shadow-lg"
				style="width: {displayWidth}px; height: {displayHeight}px;"
			>
				{#if page.size}
					{@const { width, height } = page.size}
					{#key page.pageId}
						<PageLayers width={width} height={height} cleaned={showsCleaned} />

						{#if showsCleaned}
							<RedrawingOverlay intrinsicWidth={width} intrinsicHeight={height} />
							<RedrawingCanvasOverlay intrinsicWidth={width} intrinsicHeight={height} />
							<PageLayers width={width} height={height} cleaned isOnTop />
						{/if}

						{#if layers.isEditingPanels}
							<!-- Only the panels, so that nothing else is in the way. -->
						{:else if editorState.activeSession === 'detection' || editorState.activeSession === 'translation'}
							<BubbleOverlay intrinsicWidth={width} intrinsicHeight={height} />
						{:else if editorState.activeSession === 'typesetting'}
							<TypesettingOverlay intrinsicWidth={width} intrinsicHeight={height} />
						{:else if editorState.activeSession === 'quality'}
							<QualityOverlay intrinsicWidth={width} intrinsicHeight={height} />
						{/if}

						<PanelOverlay width={width} height={height} />
					{/key}
				{/if}
			</div>
		</div>

		{#if Toolbar}
			<div
				role="toolbar"
				aria-label="Tools"
				class="border-line bg-surface absolute bottom-6 left-1/2 z-50 flex w-max -translate-x-1/2 items-center gap-1 rounded-xl border px-3 py-2 shadow-2xl"
			>
				<Toolbar />
			</div>
		{/if}
	{:else}
		<div class="text-ink flex h-full flex-col items-center justify-center gap-3">
			<div
				class="border-line-heavy text-faint flex aspect-square w-32 items-center justify-center rounded-lg border-3 border-dashed"
			>
				<Upload size={48} />
			</div>
			<p class="text-center text-lg font-semibold">Import Manga Page</p>
			<p class="text-muted text-center text-base font-semibold">
				Upload a manga page to start translating
			</p>
			<div class="flex flex-row items-center justify-center gap-3">
				<Open buttonName={'Upload Image'} variant={'default'} icon={Upload} />
				<Button icon={Plus} variant={'outline'}>Create New Project</Button>
			</div>
		</div>
	{/if}
</div>
