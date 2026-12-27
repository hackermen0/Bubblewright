import { editorState } from './Editor.svelte';
import { layers } from './Layers.svelte';
import type { MangaPage } from './EditorTypes';

/** What can be undone on a page. */
const PARTS = ['bubbles', 'redrawingStrokes', 'panels', 'layers'] as const;

export type PageSnapshot = { pageId: string } & Pick<MangaPage, (typeof PARTS)[number]>;

const isSame = (a: PageSnapshot, b: PageSnapshot) =>
    a.pageId === b.pageId && PARTS.every((part) => JSON.stringify(a[part]) === JSON.stringify(b[part]));

class HistoryManager {
    undoStack = $state<PageSnapshot[]>([]);
    redoStack = $state<PageSnapshot[]>([]);

    get canUndo() {
        return this.undoStack.length > 0;
    }

    get canRedo() {
        return this.redoStack.length > 0;
    }

    captureSnapshot(pageId: string): PageSnapshot | null {
        const page = editorState.pages.find(p => p.pageId === pageId);
        if (!page) return null;

        const { bubbles, redrawingStrokes, panels, layers } = page;
        return JSON.parse(JSON.stringify({ pageId, bubbles, redrawingStrokes, panels, layers }));
    }

    pushSnapshot(snapshot: PageSnapshot) {
        if (this.undoStack.length > 0) {
            if (isSame(this.undoStack[this.undoStack.length - 1], snapshot)) return;
        }
        this.undoStack.push(snapshot);
        this.redoStack = [];
    }

    recordState(pageId: string) {
        const snapshot = this.captureSnapshot(pageId);
        if (snapshot) {
            this.pushSnapshot(snapshot);
        }
    }

    recordSnapshotChange(pageId: string, originalSnapshot: PageSnapshot) {
        const currentSnapshot = this.captureSnapshot(pageId);
        if (currentSnapshot && !isSame(originalSnapshot, currentSnapshot)) {
            this.pushSnapshot(originalSnapshot);
        }
    }

    undo() {
        if (!this.canUndo) return;

        const snapshot = this.undoStack.pop()!;
        const page = editorState.pages.find(p => p.pageId === snapshot.pageId);
        if (!page) return;

        const currentSnapshot = this.captureSnapshot(snapshot.pageId);
        if (currentSnapshot) {
            this.redoStack.push(currentSnapshot);
        }

        this.applySnapshot(page, snapshot);
    }

    redo() {
        if (!this.canRedo) return;

        const snapshot = this.redoStack.pop()!;
        const page = editorState.pages.find(p => p.pageId === snapshot.pageId);
        if (!page) return;

        const currentSnapshot = this.captureSnapshot(snapshot.pageId);
        if (currentSnapshot) {
            this.undoStack.push(currentSnapshot);
        }

        this.applySnapshot(page, snapshot);
    }

    private async applySnapshot(page: MangaPage, snapshot: PageSnapshot) {
        if (editorState.activePageId !== snapshot.pageId) {
            editorState.setActivePage(snapshot.pageId);
        }

        page.bubbles = snapshot.bubbles;
        page.redrawingStrokes = snapshot.redrawingStrokes;
        // Finding them is nothing the user did, so it is not undone either.
        page.panels = snapshot.panels ?? page.panels;
        page.layers = snapshot.layers;

        try {
            await Promise.all([
                editorState.saveBubbles(),
                editorState.saveRedrawingStrokes(),
                editorState.saveTypesetting(),
                layers.save(page)
            ]);
        } catch (e) {
            console.error("Failed to save undone/redone state to server:", e);
        }
    }

    clear() {
        this.undoStack = [];
        this.redoStack = [];
    }
}

export const historyManager = new HistoryManager();
