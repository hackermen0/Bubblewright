/** The layers of the open page: what is hidden or locked, and the panels it is divided into. */
import { apiFindPanels, apiSaveLayers } from './EditorApi';
import { editorState } from './Editor.svelte';
import { historyManager } from './History.svelte';
import type { MangaBubble, MangaPage, Point } from './EditorTypes';
import { save } from './saving';
import { toasts } from './Toasts.svelte';
import { crosses, cutPanel, insertPanel } from '$lib/layers/panels';
import {
	byKey,
	forgetBubbles,
	forgetLayers,
	insideKey,
	layerTree,
	moveLayer,
	renameLayer,
	textKey,
	toggleLayer,
	type Place
} from '$lib/layers/tree';

export type PanelTool = 'edit' | 'draw' | 'cut' | 'delete';

class Layers {
	/** The canvas edits panels instead of bubbles. */
	isEditingPanels = $state(false);
	panelTool = $state<PanelTool>('edit');
	activePanelId = $state<number | null>(null);
	/** The layer under the mouse in the Layers panel, which the page then shows. */
	pointedAt = $state<string | null>(null);
	isFinding = $state(false);
	private finding: Promise<void> | null = null;
	/** Pages whose panels could not be found, so that this isn't tried forever. */
	private failed = new Set<MangaPage>();

	tree = $derived(editorState.activePage ? layerTree(editorState.activePage) : []);
	nodes = $derived(byKey(this.tree));

	isHidden(key: string): boolean {
		return this.nodes.get(key)?.isHidden ?? false;
	}

	isLocked(key: string): boolean {
		return this.nodes.get(key)?.isLocked ?? false;
	}

	/** Whether brush strokes can be added, and would show. */
	get canRedraw(): boolean {
		return !this.isEditingPanels && !this.isLocked('redrawing') && !this.isHidden('redrawing');
	}

	/** Neither the lettering nor anything else about it may change. */
	isTextLocked = (bubble?: MangaBubble) => !!bubble && this.isLocked(textKey(bubble));
	isShapeLocked = (bubble?: MangaBubble) => !!bubble && this.isLocked(insideKey(bubble));
	isAnyLocked = (bubble?: MangaBubble) => this.isTextLocked(bubble) || this.isShapeLocked(bubble);

	/** The bubbles of a page whose text is locked. */
	lockedTexts(page: MangaPage): number[] {
		const nodes = byKey(layerTree(page));
		return page.bubbles.filter((b) => nodes.get(textKey(b))?.isLocked).map((b) => b.id);
	}

	/** Those that must not be deleted. */
	lockedBubbles(page: MangaPage): number[] {
		const nodes = byKey(layerTree(page));
		const isLocked = (key: string) => nodes.get(key)?.isLocked;
		return page.bubbles
			.filter((b) => isLocked(textKey(b)) || isLocked(insideKey(b)))
			.map((b) => b.id);
	}

	/** Changes something about the layers of the open page, which can then be undone. */
	private change(make: (page: MangaPage) => void) {
		const page = editorState.activePage;
		if (!page) return;
		const before = historyManager.captureSnapshot(page.pageId);
		make(page);
		if (before) historyManager.recordSnapshotChange(page.pageId, before);
		this.save(page);
	}

	toggle(what: 'hidden' | 'locked', key: string) {
		this.change((page) => toggleLayer(page.layers, what, key));
	}

	rename(key: string, name: string) {
		this.change((page) => renameLayer(page.layers, key, name));
	}

	move(key: string, target: string, place: Place) {
		this.change((page) => moveLayer(page, key, target, place));
	}

	/** For bubbles that are gone, before another one gets the same number. */
	forget(page: MangaPage, isGone: (id: number) => boolean) {
		const before = JSON.stringify(page.layers);
		forgetBubbles(page.layers, isGone);
		if (JSON.stringify(page.layers) !== before) this.save(page);
	}

	addPanel(points: Point[]) {
		this.change((page) => {
			page.panels ??= [];
			this.activePanelId = insertPanel(page.panels, points);
		});
	}

	deletePanel(id: number) {
		this.change((page) => {
			page.panels = page.panels?.filter((p) => p.id !== id);
			forgetLayers(page.layers, (key) => key === `panel-${id}`);
		});
		if (this.activePanelId === id) this.activePanelId = null;
	}

	/** Cuts every unlocked panel that the line crosses completely. */
	cutPanels(from: Point, to: Point) {
		this.change((page) => {
			for (const panel of [...(page.panels ?? [])]) {
				if (this.isLocked(`panel-${panel.id}`) || !crosses(panel.points, from, to)) continue;
				const parts = cutPanel(panel.points, from, to);
				if (!parts) continue;
				const id = Math.max(...page.panels!.map((p) => p.id)) + 1;
				panel.points = parts[0];
				const at = page.panels!.findIndex((p) => p.id === panel.id);
				page.panels!.splice(at + 1, 0, { id, points: parts[1] });
			}
		});
	}

	/** Looks for the panels, unless there are some. `again` replaces them. */
	async find(page: MangaPage, again = false) {
		while (this.finding) await this.finding;
		if (!again && (page.panels || this.failed.has(page))) return;
		this.finding = this.findNow(page, again);
		await this.finding;
	}

	private async findNow(page: MangaPage, again: boolean) {
		const workspaceId = editorState.workspaceId;
		if (!workspaceId) return;
		this.isFinding = true;
		try {
			const found = await apiFindPanels(workspaceId, page.pageId);
			if (again) historyManager.recordState(page.pageId);
			page.panels = found.map((points, i) => ({ id: i + 1, points }));
			if (again) forgetLayers(page.layers, (key) => key.startsWith('panel-'));
			this.activePanelId = null;
			await apiSaveLayers(workspaceId, page);
		} catch (error) {
			console.error('Could not find the panels:', error);
			this.failed.add(page);
			if (again) toasts.error('The panels could not be found. Check that the server is running, then try again.');
		} finally {
			this.isFinding = false;
			this.finding = null;
		}
	}

	async save(page: MangaPage | undefined = editorState.activePage) {
		const workspaceId = editorState.workspaceId;
		if (!workspaceId || !page) return;
		await save(`the layers of ${workspaceId}/${page.pageId}`, () => apiSaveLayers(workspaceId, page));
	}
}

export const layers = new Layers();
