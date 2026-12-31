import { historyManager } from './History.svelte';
import { layers } from './Layers.svelte';
import { noLayerSettings } from '$lib/layers/tree';
import {
    type Point,
    type TypesetStyle,
    DEFAULT_TYPESET_STYLE,
    type MangaBubble,
    type MagicTool,
    type RedrawingStroke,
    type RedrawingTool,
    type TypesettingTool,
    type MangaPage
} from './EditorTypes';
import {
    apiReorderPages,
    apiDeletePage,
    ModelsNotReady,
    apiDetect,
    type Detection,
    apiRunOcr,
    apiRunTranslation,
    type Which,
    apiEndTranslationWait,
    apiLoadWorkspace,
    apiSaveBubbles,
    apiSaveRedrawingStrokes,
    apiUseMagicBrush,
    apiRunInpainting,
    apiRunSFXInpainting,
    apiSaveTypesetting,
    apiMeasureSfx
} from './EditorApi';
import { addPoint, removePoint } from '$lib/export/outline';
import { loadPatches } from '$lib/export/strokes';
import { matchedTypeset } from '$lib/sfx/style';
import { save } from './saving';
import { toasts } from './Toasts.svelte';
import type { Translator } from './TranslationSettings';
import { translators } from './Translators.svelte';

class EditorState {
    activeSession = $state('detection');

    qcMode = $state<'onion' | 'split'>('onion');
    qcBlendValue = $state<number>(50);
    qcSplitPercentage = $state<number>(50);
    qcHighlightInpaint = $state<boolean>(false);
    exportHandler = $state<(() => Promise<void>) | null>(null);

    workspaceId = $state<string | null>(null);
    workspaceName = $state<string | null>(null);
    /** The series that the open chapter is in. */
    series = $state<{ id: string; name: string } | null>(null);
    activePageId = $state<string | null>(null);
    activeBubbleId = $state<number | null>(null);
    isProcessing = $state<boolean>(false);
    isOcrProcessing = $state<boolean>(false);
    isTranslating = $state<boolean>(false);
    /** The translation that is running, once it takes longer than usual. */
    translationWait = $state<{
        page: MangaPage;
        since: number;
        halfPrice: boolean;
        translator?: Translator;
    } | null>(null);
    isMatchingSfx = $state<boolean>(false);
    pages = $state<MangaPage[]>([]);

    activeDetectionTool = $state<'edit' | 'drag' | 'create' | 'create-sfx' | 'delete'>('edit');
    activeRedrawingTool = $state<RedrawingTool>('pan');
    /** Whether the magic eraser leaves everything alone that is no lettering. */
    erasesLettersOnly = $state(true);
    /** While a magic brush works out its stroke, nothing else can be drawn. */
    isUsingMagic = $state(false);
    healBrushHardness = $state(0.75);
    healSourceMode = $state<'auto' | 'manual'>('auto');
    healSourceAnchor = $state<{ x: number; y: number } | null>(null);
    activeTypesettingTool = $state<TypesettingTool>('select');
    /** The letter of a sound effect that is being changed on its own. */
    activeLetter = $state<{ bubbleId: number; at: number } | null>(null);
    brushSize = $state(20);
    brushColor = $state('#ffffff');

    cloneSource = $state<{ x: number; y: number } | null>(null);
    initialCloneSource = $state<{ x: number; y: number } | null>(null);
    cloneDelta = $state<{ x: number; y: number } | null>(null);
    cloneAligned = $state<boolean>(true);
    isAltPressed = $state<boolean>(false);

    constructor() {
        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', (e) => {
                if (e.key === 'Alt') {
                    if (this.activeSession === 'redrawing' && this.activeRedrawingTool === 'clone') {
                        e.preventDefault();
                    }
                    this.isAltPressed = true;
                }
            });
            window.addEventListener('keyup', (e) => {
                if (e.key === 'Alt') {
                    if (this.activeSession === 'redrawing' && this.activeRedrawingTool === 'clone') {
                        e.preventDefault();
                    }
                    this.isAltPressed = false;
                }
            });
            window.addEventListener('blur', () => {
                this.isAltPressed = false;
            });
        }
    }

    setDetectionTool(tool: 'edit' | 'drag' | 'create' | 'create-sfx' | 'delete') {
        this.activeDetectionTool = tool;
    }

    setRedrawingTool(tool: RedrawingTool) {
        this.activeRedrawingTool = tool;
        if (tool !== 'heal') {
            this.healSourceAnchor = null;
            this.healSourceMode = 'auto';
        }
        if (tool !== 'clone') {
            this.cloneSource = null;
            this.initialCloneSource = null;
            this.cloneDelta = null;
        }
    }

    setTypesettingTool(tool: TypesettingTool) {
        this.activeTypesettingTool = tool;
        this.activeLetter = null;
    }

    setBrushSize(size: number) {
        this.brushSize = size;
    }

    get activePage(): MangaPage | undefined {
        return this.pages.find(p => p.pageId === this.activePageId);
    }

    setActiveSession(section: string) {
        this.activeSession = section;
    }

    initWorkspace(workspaceData: {
        workspace_id: string;
        name?: string;
        series_id: string;
        series_name: string;
        pages: any[];
    }) {
        this.activePageId = null;
        this.activeBubbleId = null;
        historyManager.clear();

        this.workspaceId = workspaceData.workspace_id;
        this.workspaceName = workspaceData.name || workspaceData.workspace_id;
        this.series = { id: workspaceData.series_id, name: workspaceData.series_name };

        if (typeof window !== 'undefined') {
            localStorage.setItem('active_manga_workspace_id', this.workspaceId);
        }

        this.pages = workspaceData.pages.map((rawPage: any) => ({
            pageId: String(Number(rawPage.page_id.replace("page_", ""))),
            originalFilename: rawPage.original_filename,
            originalUrl: rawPage.original_url,
            inpaintedUrl: rawPage.inpainted_url,
            bubbles: rawPage.bubbles || [],
            detected: rawPage.detected ?? (rawPage.bubbles && rawPage.bubbles.length > 0),
            redrawingStrokes: rawPage.redrawingStrokes || [],
            panels: rawPage.panels ?? undefined,
            layers: { ...noLayerSettings(), ...rawPage.layers }
        }));

        if (this.pages.length > 0) {
            this.setActivePage(this.pages[0].pageId);
        }
    }

    /** Gets the open chapter from the server again if it was changed somewhere else. */
    async reloadIfOpen(workspaceIds: string[]) {
        const open = this.workspaceId;
        if (!open || !workspaceIds.includes(open)) return;
        const page = this.activePageId;
        this.initWorkspace(await apiLoadWorkspace(open));
        if (page) this.setActivePage(page);
    }

    /** For chapters that are deleted: closes the open one if it is among them. */
    forgetChapters(workspaceIds: string[]) {
        // After a reload, the last open chapter is only remembered in the browser
        const open = this.workspaceId ?? localStorage.getItem('active_manga_workspace_id');
        if (!open || !workspaceIds.includes(open)) return;
        this.workspaceId = null;
        this.workspaceName = null;
        this.series = null;
        this.pages = [];
        this.activePageId = null;
        this.activeBubbleId = null;
        historyManager.clear();
        localStorage.removeItem('active_manga_workspace_id');
    }

    setActivePage(pageId: string) {
        if (this.activePageId === pageId) return;

        this.activePageId = pageId;
        layers.activePanelId = null;

        const page = this.pages.find(p => p.pageId === pageId);
        if (page && page.bubbles && page.bubbles.length > 0) {
            this.activeBubbleId = page.bubbles[0].id;
        } else {
            this.activeBubbleId = null;
        }
    }

    async reorderPages(fromIndex: number, toIndex: number) {
        if (fromIndex === toIndex) return;

        const newPages = [...this.pages];
        const [movedPage] = newPages.splice(fromIndex, 1);
        newPages.splice(toIndex, 0, movedPage);

        this.pages = newPages;

        if (this.workspaceId) {
            const workspaceId = this.workspaceId;
            const newOrderIds = this.pages.map(p => p.pageId);
            await save(`the page order of ${workspaceId}`, () => apiReorderPages(workspaceId, newOrderIds));
        }
    }

    async deletePage(pageId: string) {
        if (!this.workspaceId) return;
        try {
            const data = await apiDeletePage(this.workspaceId, pageId);
            if (data.status === 'success') {
                const index = this.pages.findIndex(p => p.pageId === pageId);
                if (index !== -1) {
                    this.pages.splice(index, 1);

                    // If the deleted page was active, activate another page
                    if (this.activePageId === pageId) {
                        if (this.pages.length > 0) {
                            const nextActiveIndex = Math.min(index, this.pages.length - 1);
                            this.setActivePage(this.pages[nextActiveIndex].pageId);
                        } else {
                            this.activePageId = null;
                            this.activeBubbleId = null;
                        }
                    }
                }
            }
        } catch (error) {
            console.error("Delete page failed:", error);
            toasts.error("The page was not deleted. Check that the server is running, then try again.");
        }
    }

    loadDummyBubbles() {
        const page = this.activePage;
        if (!page) return;

        page.bubbles = [
            {
                id: 1,
                points: [
                    { x: 150, y: 100 }, { x: 350, y: 100 },
                    { x: 400, y: 200 }, { x: 350, y: 300 },
                    { x: 200, y: 350 }, { x: 150, y: 300 },
                    { x: 100, y: 200 }
                ],
                ja_text: "テスト",
                en_text: "Test bubble",
                is_sfx: false
            }
        ];
    }

    /**
     * Finds speech bubbles or sound effects and adds those that are missing. Only "reset" replaces
     * what is on the page. Returns how many were added, or null if it failed.
     */
    async detect(what: Detection = 'bubbles'): Promise<number | null> {
        // Kept for the whole request: another page may be open when it returns.
        const page = this.activePage;
        if (!this.workspaceId || !page) return null;
        historyManager.recordState(page.pageId);

        this.isProcessing = true;
        const keep = what === 'reset' ? layers.lockedBubbles(page) : [];

        try {
            const { bubbles, added } = await apiDetect(this.workspaceId, page.pageId, what, keep);
            if (what === 'reset') layers.forget(page, (id) => !keep.includes(id));
            page.bubbles = bubbles;
            page.detected = true;
            if (page.pageId === this.activePageId) {
                const isThere = bubbles.some((b) => b.id === this.activeBubbleId);
                this.activeBubbleId =
                    added[0] ?? (isThere ? this.activeBubbleId : (bubbles[0]?.id ?? null));
            }
            return added.length;
        } catch (error) {
            console.error("Detection failed:", error);
            this.sayFailed(error, "The detection did not work.");
            return null;
        } finally {
            this.isProcessing = false;
        }
    }

    /** Deletes a bubble or sound effect. Detection won't add it again. */
    async deleteBubble(id: number) {
        const page = this.activePage;
        const bubble = page?.bubbles.find((b) => b.id === id);
        if (!page || !bubble || layers.isAnyLocked(bubble)) return;
        historyManager.recordState(page.pageId);
        page.bubbles = page.bubbles.filter((b) => b.id !== id);
        layers.forget(page, (gone) => gone === id);
        if (this.activeBubbleId === id) this.activeBubbleId = page.bubbles[0]?.id ?? null;
        await this.saveBubbles(bubble.points);
    }

    /** Who says a bubble: the id of a character, '' for nobody, or null for who was found. */
    async setSpeaker(id: number, speaker: string | null) {
        const page = this.activePage;
        const bubble = page?.bubbles.find((b) => b.id === id);
        if (!page || !bubble) return;
        historyManager.recordState(page.pageId);
        bubble.speaker = speaker;
        await this.saveBubbles();
    }

    /** Reads the Japanese where there is none yet, or what is asked for. Returns whether it worked. */
    async runOcr(page: MangaPage | undefined = this.activePage, which: Which = {}): Promise<boolean> {
        if (!this.workspaceId || !page) return false;
        historyManager.recordState(page.pageId);

        this.isOcrProcessing = true;

        try {
            const keep = layers.lockedTexts(page);
            const data = await apiRunOcr(this.workspaceId, page.pageId, { ...which, keep });
            page.bubbles = data.bubbles;
            if (page.pageId === this.activePageId && this.activeBubbleId === null) {
                this.activeBubbleId = page.bubbles[0]?.id ?? null;
            }
            return true;
        } catch (error) {
            console.error("Manga OCR failed:", error);
            this.sayFailed(error, "The Japanese could not be read.");
            return false;
        } finally {
            this.isOcrProcessing = false;
        }
    }

    /**
     * Translates what is missing, or the whole page `again`, or only one bubble.
     * Returns how many texts got English, or null if it failed or was stopped.
     */
    async runTranslation(
        page: MangaPage | undefined = this.activePage,
        which: Which = {}
    ): Promise<number | null> {
        if (!this.workspaceId || !page) return null;
        historyManager.recordState(page.pageId);

        this.isTranslating = true;
        const translator = translators.current;
        // A model on this computer always takes a while
        if (translator?.isLocal) {
            this.translationWait = { page, since: Date.now(), halfPrice: false, translator };
        }

        try {
            const data = await apiRunTranslation(
                this.workspaceId,
                page.pageId,
                { ...which, keep: layers.lockedTexts(page) },
                ({ seconds, half_price }) => {
                    this.translationWait = {
                        page,
                        since: Date.now() - seconds * 1000,
                        halfPrice: half_price,
                        translator
                    };
                }
            );
            if (data.status === 'success') {
                page.bubbles = data.bubbles;
                const count = (data.translated ?? 0) + (data.free ?? 0);
                if (count > 0 && page !== this.activePage) this.sayTranslated(page);
                if (data.spent?.refused) this.sayRefused(data.spent.refused, translator);
                return count;
            }
        } catch (error) {
            console.error("Translation failed:", error);
            toasts.error(`The translation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        } finally {
            this.isTranslating = false;
            this.translationWait = null;
        }
        return null;
    }

    private sayFailed(error: unknown, what: string) {
        if (error instanceof ModelsNotReady && error.message) toasts.info(error.message);
        else toasts.error(`${what} Check that the server is running, then try again.`);
    }

    private sayRefused(texts: number, translator?: Translator) {
        toasts.info(
            `${translator?.name ?? 'The model'} refused to translate ${texts === 1 ? '1 text' : `${texts} texts`}. Try another model, or type the English yourself.`
        );
    }

    /** For a page that the user has left in the meantime. */
    private sayTranslated(page: MangaPage) {
        const isHere = this.pages.includes(page);
        toasts.success(`${page.originalFilename} is translated.`, {
            action: isHere ? { label: 'Show page', run: () => this.setActivePage(page.pageId) } : undefined
        });
    }

    /** Gives up on the running translation, or gets it at full price instead of waiting. */
    async endTranslationWait(how: 'stop' | 'full-price') {
        const wait = this.translationWait;
        if (!this.workspaceId || !wait) return;
        try {
            await apiEndTranslationWait(this.workspaceId, wait.page.pageId, how);
            if (how === 'full-price' && this.translationWait) this.translationWait.halfPrice = false;
        } catch (error) {
            console.error('Could not end the wait for a translation:', error);
            toasts.error('That did not reach the server. Check that the server is running, then try again.');
        }
    }

    async saveBubbles(deleted?: Point[]) {
        const [workspaceId, page] = [this.workspaceId, this.activePage];
        if (!workspaceId || !page) return;
        page.detected = true;
        // A deletion that could not be saved must not be forgotten when the page is saved later
        const what = `the bubbles of ${workspaceId}/${page.pageId}` + (deleted ? JSON.stringify(deleted) : '');
        await save(what, () => apiSaveBubbles(workspaceId, page.pageId, page.bubbles, deleted));
    }

    async saveRedrawingStrokes(page = this.activePage) {
        const workspaceId = this.workspaceId;
        if (!workspaceId || !page) return;
        await save(`the strokes of ${workspaceId}/${page.pageId}`, () =>
            apiSaveRedrawingStrokes(workspaceId, page.pageId, page.redrawingStrokes)
        );
    }

    /**
     * Adds a stroke of a magic brush. `picture` is the page with the strokes made so far.
     * Returns false if there was nothing for the brush to change.
     */
    async useMagicBrush(
        picture: Promise<Blob>,
        stroke: { type: MagicTool } & Pick<RedrawingStroke, 'points' | 'brushSize'>,
        lettersOnly: boolean
    ): Promise<boolean> {
        const [workspaceId, page] = [this.workspaceId, this.activePage];
        if (!workspaceId || !page || this.isUsingMagic) return true;
        this.isUsingMagic = true;
        try {
            const patch = await apiUseMagicBrush(workspaceId, page.pageId, await picture, stroke, lettersOnly);
            if (!patch) return false;
            const drawn: RedrawingStroke = { ...stroke, brushColor: '#ffffff', patch };
            await loadPatches([drawn]);
            // Another chapter may be open by now.
            if (this.workspaceId !== workspaceId) return true;
            historyManager.recordState(page.pageId);
            page.redrawingStrokes.push(drawn);
            this.saveRedrawingStrokes(page);
        } catch (error) {
            console.error('The magic brush failed:', error);
            this.sayFailed(error, 'The magic brush did not work.');
        } finally {
            this.isUsingMagic = false;
        }
        return true;
    }

    async runInpainting(borderErosion: number = 2) {
        // Kept for the whole request: another page may be open when it returns.
        const page = this.activePage;
        if (!this.workspaceId || !page) return;
        historyManager.recordState(page.pageId);

        this.isProcessing = true;

        try {
            const data = await apiRunInpainting(this.workspaceId, page.pageId, page.bubbles, borderErosion);
            if (data.status === 'success') {
                page.inpaintedUrl = data.inpainted_url + "?t=" + Date.now();
            }
        } catch (error) {
            console.error("Inpainting failed:", error);
            this.sayFailed(error, "The bubbles were not cleared.");
        } finally {
            this.isProcessing = false;
        }
    }

    async runSFXInpainting(borderErosion: number = 2) {
        // Kept for the whole request: another page may be open when it returns.
        const page = this.activePage;
        if (!this.workspaceId || !page) return;
        historyManager.recordState(page.pageId);

        this.isProcessing = true;

        try {
            const data = await apiRunSFXInpainting(this.workspaceId, page.pageId, page.bubbles, borderErosion);
            if (data.status === 'success') {
                page.inpaintedUrl = data.inpainted_url + "?t=" + Date.now();
                // Found by the server when the page had no sound effects marked yet.
                page.bubbles.push(...(data.found_sfx ?? []));
                if (!page.bubbles.some((b) => b.is_sfx)) {
                    toasts.info("No sound effects were found on this page. To clear one anyway, draw around it with the SFX / Text pen in the Detection tab, then use Auto Clear SFX again.");
                }
            }
        } catch (error) {
            console.error("SFX Inpainting failed:", error);
            this.sayFailed(error, "The sound effects were not cleared.");
        } finally {
            this.isProcessing = false;
        }
    }

    initializeTypesetStyles() {
        const page = this.activePage;
        if (!page) return;

        for (const bubble of page.bubbles) {
            if (!bubble.typeset) {
                bubble.typeset = { ...DEFAULT_TYPESET_STYLE };
            }
        }
    }

    /**
     * Letters sound effects in the style of the original. Those that turn out to be
     * captions get plain text, unless `asked` says the user wants this one lettered.
     */
    async matchSfx(ids: number[], asked: boolean = false) {
        // Kept for the whole request: another page may be open when it returns.
        const page = this.activePage;
        if (!this.workspaceId || !page || this.isMatchingSfx) return;
        const workspaceId = this.workspaceId;
        this.isMatchingSfx = true;

        try {
            const locked = layers.lockedTexts(page);
            const bubbles = page.bubbles.filter((b) => ids.includes(b.id) && !locked.includes(b.id));
            const measured = await apiMeasureSfx(workspaceId, page.pageId, bubbles);
            historyManager.recordState(page.pageId);
            for (const result of measured) {
                const bubble = page.bubbles.find((b) => b.id === result.id);
                if (bubble) bubble.typeset = matchedTypeset(bubble, result, asked);
            }
            await apiSaveTypesetting(workspaceId, page.pageId, page.bubbles);
        } catch (error) {
            console.error("Matching sound effects failed:", error);
            toasts.error("The sound effects could not be matched. Check that the server is running, then try again.");
        } finally {
            this.isMatchingSfx = false;
        }
    }

    /** Takes a point out of a bubble's outline, unless it needs them all. */
    deletePoint(bubble: MangaBubble, index: number) {
        this.changeOutline(bubble, () => removePoint(bubble, index));
    }

    /** Adds a point to a bubble's outline, if it passes within `reach` of this place. */
    addPoint(bubble: MangaBubble, at: Point, reach: number) {
        this.changeOutline(bubble, () => addPoint(bubble, at, reach));
    }

    private changeOutline(bubble: MangaBubble, change: () => boolean) {
        if (!this.activePageId || layers.isShapeLocked(bubble)) return;
        const before = historyManager.captureSnapshot(this.activePageId);
        if (!before || !change()) return;
        historyManager.recordSnapshotChange(this.activePageId, before);
        this.saveBubbles();
        if (bubble.typeset) this.saveTypesetting();
    }

    /** Says whether a region is a sound effect; if not, it goes back to plain text. */
    markAsSfx(id: number, isSfx: boolean) {
        const page = this.activePage;
        const bubble = page?.bubbles.find((b) => b.id === id);
        if (!page || !bubble || layers.isAnyLocked(bubble)) return;
        historyManager.recordState(page.pageId);
        bubble.is_sfx = isSfx;
        if (!isSfx && bubble.typeset) bubble.typeset.sfx = null;
        this.saveBubbles();
    }

    async saveTypesetting() {
        const [workspaceId, page] = [this.workspaceId, this.activePage];
        if (!workspaceId || !page) return;
        await save(`the lettering of ${workspaceId}/${page.pageId}`, () =>
            apiSaveTypesetting(workspaceId, page.pageId, page.bubbles)
        );
    }
}

export const editorState = new EditorState();
export * from './EditorTypes';