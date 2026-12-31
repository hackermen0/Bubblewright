import type { Language } from '$lib/components/Library/languages';
import type { Story } from '$lib/series/story';
import { BACKEND_URL } from '$lib/config';
import type { MangaBubble, MangaPage, Patch, Point, RedrawingStroke } from './EditorTypes';
import type { MeasuredSfx } from '$lib/sfx/style';
import { modelSetup } from './ModelSetup.svelte';

/** The server is still downloading a model. The message is meant for the user. */
export class ModelsNotReady extends Error {}

async function failure(response: Response): Promise<Error> {
    if (response.status !== 503) return new Error(`Server responded with status ${response.status}`);
    // Models can also go missing while the app is open, so make sure the progress is shown.
    modelSetup.inBackground = true;
    modelSetup.check();
    return new ModelsNotReady((await response.json().catch(() => ({}))).detail);
}


/** A saved chapter. The server calls it a workspace. */
export interface ChapterMetadata {
    workspace_id: string;
    series_id: string;
    name: string;
    pages_count: number;
    cover_url: string | null;
    /** What happens in it, for the translator. */
    summary: string;
    /** Unix timestamp in seconds. */
    updated_at: number;
}

export interface SeriesMetadata {
    series_id: string;
    name: string;
    /** What the raw pages are in. */
    language: Language;
    /** In reading order. */
    chapters: ChapterMetadata[];
    /** When a chapter was last edited, as a Unix timestamp in seconds. */
    updated_at: number;
}

/**
 * Lists the series with their chapters, most recently edited first.
 */
export async function apiListSeries(): Promise<SeriesMetadata[]> {
    const response = await fetch(`${BACKEND_URL}/api/series`);
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return (await response.json()).series ?? [];
}

async function ask(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body?: object
): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
    });
    if (!response.ok) {
        const { detail } = await response.json().catch(() => ({}));
        const error = new Error(detail || `Server responded with status ${response.status}`);
        // The server says why, in words meant for the user
        if (response.status === 409) error.name = 'Refused';
        throw error;
    }
    return response.json();
}

type SeriesValues = Pick<SeriesMetadata, 'name' | 'language'>;

/** Makes a series without chapters and returns its id. */
export const apiCreateSeries = async (values: SeriesValues): Promise<string> =>
    (await ask('series', 'POST', values)).series.series_id;

export const apiUpdateSeries = (seriesId: string, values: SeriesValues) =>
    ask(`series/${seriesId}`, 'PATCH', values);

/** Deletes a series with its chapters. `chapters` is how many the user agreed to delete. */
export const apiDeleteSeries = (seriesId: string, chapters: number) =>
    ask(`series/${seriesId}?chapters=${chapters}`, 'DELETE');

/** Renames a chapter or moves it to another series. */
export const apiUpdateChapter = (
    workspaceId: string,
    changes: { name?: string; series_id?: string; summary?: string }
) => ask(`workspace/${workspaceId}`, 'PATCH', changes);

export const apiDeleteChapter = (workspaceId: string) =>
    ask(`workspace/${workspaceId}`, 'DELETE');

export const apiLoadStory = (seriesId: string): Promise<Story> =>
    ask(`series/${seriesId}/knowledge`, 'GET');

export const apiSaveStory = (seriesId: string, story: Story) =>
    ask(`series/${seriesId}/knowledge`, 'PUT', story);

/** Cuts a square out of a page, in pixels of the page. Returns the file name of the picture. */
export const apiCutFace = async (
    seriesId: string,
    square: { workspace_id: string; page_id: string; x: number; y: number; size: number }
): Promise<string> => (await ask(`series/${seriesId}/face`, 'POST', square)).face;

export const faceUrl = (seriesId: string, face: string) =>
    `${BACKEND_URL}/workspaces/series/${seriesId}/${face}`;

/** The English of one bubble. */
export interface SeriesText {
    workspace_id: string;
    chapter: string;
    page_id: string;
    bubble_id: number;
    text: string;
}

export const apiSeriesTexts = async (seriesId: string): Promise<SeriesText[]> =>
    (await ask(`series/${seriesId}/texts`, 'GET')).texts;

export interface TextChange extends SeriesText {
    before: string;
    after: string;
}

/** Changes texts that still are what they were. Returns how many were changed. */
export const apiChangeTexts = async (seriesId: string, changes: TextChange[]): Promise<number> =>
    (await ask(`series/${seriesId}/texts`, 'POST', { changes })).changed;

/** The story and its faces, as they go in a file. */
export const apiExportStory = (seriesId: string): Promise<object> =>
    ask(`series/${seriesId}/export`, 'GET');

/** Checks the contents of such a file and keeps its faces, but doesn't add it to the series. */
export const apiReadStoryFile = (seriesId: string, contents: object): Promise<Story> =>
    ask(`series/${seriesId}/import`, 'POST', contents);

const storyUrl = (workspaceId: string) => `${BACKEND_URL}/api/workspace/${workspaceId}/story`;

export interface FillInPreview {
    pages: number;
    /** Pages whose text nobody has read yet. */
    unread: { page_id: string; detected: boolean }[];
    lines: number;
    model: string;
    half_price: boolean;
    dollars: number | null;
}

/** What filling in from a chapter would send and cost. Sends nothing. */
export const apiPreviewFillIn = (workspaceId: string): Promise<FillInPreview> =>
    ask(`workspace/${workspaceId}/story/preview`, 'GET');

/**
 * Asks the translator for suggestions from the text of a chapter. They are kept with the series until
 * the user has looked at them. Returns false if the user stopped it.
 */
export const apiFillIn = async (
    workspaceId: string,
    onWorking: (progress: TranslationProgress) => void
): Promise<boolean> => (await untilDone(storyUrl(workspaceId), {}, onWorking)).status === 'success';

export const apiEndFillIn = (workspaceId: string, how: 'stop' | 'full-price') =>
    endWait(storyUrl(workspaceId), how);

export interface WaitingSuggestions {
    workspace_id: string;
    /** Name of the chapter they are from. */
    chapter: string;
    story: Story;
    summary: string;
}

export const apiWaitingSuggestions = async (seriesId: string): Promise<WaitingSuggestions[]> =>
    (await ask(`series/${seriesId}/suggestions`, 'GET')).suggestions;

export const apiForgetSuggestions = (seriesId: string, workspaceId: string) =>
    ask(`series/${seriesId}/suggestions/${workspaceId}`, 'DELETE');

export interface CharacterFinderStatus {
    state: 'ready' | 'downloading' | 'failed' | 'missing';
    /** Why it failed, for the user to read. */
    problem: string;
    /** In bytes. */
    done: number;
    total: number;
}

export const apiCharacterFinder = (): Promise<CharacterFinderStatus> =>
    ask('character-finder', 'GET');

/** Only after the user has agreed to its licence. */
export const apiDownloadCharacterFinder = (): Promise<CharacterFinderStatus> =>
    ask('character-finder/download', 'POST');

/** Someone that was found on a page. */
export interface PersonOnPage {
    workspace_id: string;
    page_id: string;
    index: number;
}

/** A square on a page, in its pixels. */
export interface FacePlace {
    workspace_id: string;
    page_id: string;
    x: number;
    y: number;
    size: number;
}

/** Pictures of what seems to be one person, the most typical first. */
export interface UnknownPerson {
    people: PersonOnPage[];
    /** How many pages they are on. */
    pages: number;
    face: FacePlace;
}

export const personUrl = ({ workspace_id, page_id, index }: PersonOnPage) =>
    `${BACKEND_URL}/api/workspace/${workspace_id}/page/${page_id}/people/${index}`;

/** For each chapter, how many pages it has and on which nobody was looked for yet. */
export const apiPagesToLookAt = async (
    seriesId: string
): Promise<{ workspace_id: string; pages: number; new: string[] }[]> =>
    (await ask(`series/${seriesId}/people`, 'GET')).chapters;

/** Who says the bubbles of a page as far as that was worked out: character ids by bubble id. */
export interface FoundSpeakers {
    looked: boolean;
    speakers: Record<number, string>;
}

export const apiSpeakers = (workspaceId: string, pageId: string): Promise<FoundSpeakers> =>
    ask(`workspace/${workspaceId}/page/${pageId}/people`, 'GET');

/** Finds the people on a page, and unless told not to, which known characters they are. */
export const apiLookAtPage = (
    workspaceId: string,
    pageId: string,
    recognise = true
): Promise<FoundSpeakers> =>
    ask(`workspace/${workspaceId}/page/${pageId}/people`, 'POST', { recognise });

/** Finds the known characters on all pages, and returns who is left. */
export const apiRecognise = async (seriesId: string): Promise<UnknownPerson[]> =>
    (await ask(`series/${seriesId}/people/recognise`, 'POST')).unknown;

/** `who` is the id of a character, or "nobody" for someone who doesn't matter. */
export const apiSayWho = (seriesId: string, people: PersonOnPage[], who: string) =>
    ask(`series/${seriesId}/people/who`, 'POST', { people, who });

/** Everywhere a character was found, and where a face can be cut. */
export const apiPicturesOf = (
    seriesId: string,
    who: string
): Promise<{ people: PersonOnPage[]; face: FacePlace | null }> =>
    ask(`series/${seriesId}/people/${who}`, 'GET');

export interface TranslationPreview {
    /** Null if there is nothing to translate on the page. */
    request: { instructions: string; text: string; tokens_in: number; tokens_out: number } | null;
    is_finished: boolean;
    texts: number;
    image: boolean;
    model: string;
    half_price: boolean;
    dollars: number | null;
}

/** What would be sent to the translator for a page. Sends nothing. */
export const apiPreviewTranslation = (
    workspaceId: string,
    pageId: string
): Promise<TranslationPreview> =>
    ask(`workspace/${workspaceId}/page/${pageId}/translate/preview`, 'GET');

/**
 * Loads a saved chapter, ready for `editorState.initWorkspace`.
 */
export async function apiLoadWorkspace(workspaceId: string): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}`);
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return (await response.json()).workspace;
}

/**
 * Creates a chapter from a set of page images, in a series that exists.
 */
export async function apiCreateWorkspace(
    name: string,
    files: File[],
    seriesId: string
): Promise<any> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    formData.append('name', name);
    formData.append('series_id', seriesId);

    const response = await fetch(`${BACKEND_URL}/api/workspace/create`, {
        method: 'POST',
        body: formData
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return (await response.json()).workspace;
}

/**
 * Reorders the pages in a workspace on the backend.
 */
export async function apiReorderPages(workspaceId: string, pageIds: string[]): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_order: pageIds })
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return response.json();
}

/**
 * Deletes a page from the workspace on the backend.
 */
export async function apiDeletePage(workspaceId: string, pageId: string): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}`, {
        method: 'DELETE'
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return response.json();
}

/** What detection looks for. "reset" replaces all that is on the page; the others only add. */
export type Detection = 'bubbles' | 'sfx' | 'reset';

const DETECTION_ROUTES = { bubbles: 'detect', sfx: 'detect-sfx', reset: 'detect-reset' };

/**
 * Finds speech bubbles or sound effects. `added` are the ids of those that are new, and `keep`
 * those that "reset" leaves alone.
 */
export async function apiDetect(
    workspaceId: string,
    pageId: string,
    what: Detection,
    keep: number[] = []
): Promise<{ bubbles: MangaBubble[]; added: number[] }> {
    const response = await fetch(
        `${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/${DETECTION_ROUTES[what]}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keep })
        }
    );
    if (!response.ok) {
        throw await failure(response);
    }
    return response.json();
}

/**
 * What to read or translate: what is missing, or everything `again`, or only one bubble. Those
 * in `keep` are left alone.
 */
export type Which = { again?: boolean; bubble_id?: number; keep?: number[] };

/**
 * Reads the Japanese on a page. By default only where there is no text yet, in either language,
 * so that what the user wrote is kept.
 */
export async function apiRunOcr(workspaceId: string, pageId: string, which: Which = {}): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(which)
    });
    if (!response.ok) {
        throw await failure(response);
    }
    return response.json();
}

/** How a translation that is still running is doing. */
export type TranslationProgress = { seconds: number; half_price: boolean };

const translateUrl = (workspaceId: string, pageId: string) =>
    `${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/translate`;

/**
 * Translates what has no translation yet. `again` asks for the whole page, and `bubble_id` for
 * one bubble, even if it is translated already. Half-price requests can take minutes, so the
 * server answers "working" now and then, which goes to `onWorking`, until the translation is
 * done or stopped.
 */
export async function apiRunTranslation(
    workspaceId: string,
    pageId: string,
    options: Which = {},
    onWorking?: (progress: TranslationProgress) => void
): Promise<any> {
    return untilDone(translateUrl(workspaceId, pageId), options, onWorking);
}

/** Starts work that takes long, and asks how it is going until it has finished. */
async function untilDone(
    url: string,
    options: object,
    onWorking?: (progress: TranslationProgress) => void
): Promise<any> {
    let response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options)
    });
    while (true) {
        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.detail || `Server responded with status ${response.status}`);
        }
        const data = await response.json();
        if (data.status !== 'working') return data;
        onWorking?.(data);
        response = await fetch(url);
    }
}

/** Ends the wait for a translation: by giving up, or by paying the full price for this page. */
export const apiEndTranslationWait = (
    workspaceId: string,
    pageId: string,
    how: 'stop' | 'full-price'
) => endWait(translateUrl(workspaceId, pageId), how);

async function endWait(url: string, how: 'stop' | 'full-price'): Promise<void> {
    const response =
        how === 'stop'
            ? await fetch(url, { method: 'DELETE' })
            : await fetch(`${url}/full-price`, { method: 'POST' });
    if (!response.ok) throw await failure(response);
}

/**
 * Saves current manga speech bubble layouts.
 */
/** `deleted` is the outline of one that was just deleted, so that detection doesn't bring it back. */
export async function apiSaveBubbles(
    workspaceId: string,
    pageId: string,
    bubbles: MangaBubble[],
    deleted?: Point[]
): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/bubbles`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bubbles, deleted })
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return response.json();
}

/**
 * Saves redrawing tool brush strokes.
 */
export async function apiSaveRedrawingStrokes(workspaceId: string, pageId: string, strokes: RedrawingStroke[]): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/strokes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strokes })
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return response.json();
}

/** What a magic brush changes on a page that looks like `picture`, or null for nothing. */
export async function apiUseMagicBrush(
    workspaceId: string,
    pageId: string,
    picture: Blob,
    stroke: Pick<RedrawingStroke, 'type' | 'points' | 'brushSize'>,
    lettersOnly: boolean
): Promise<Patch | null> {
    const body = new FormData();
    body.append('picture', picture, 'page.png');
    body.append('stroke', JSON.stringify({ ...stroke, letters_only: lettersOnly }));
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/magic`, {
        method: 'POST',
        body
    });
    if (!response.ok) throw await failure(response);
    return (await response.json()).patch;
}

/** A picture of the page at twice the size, with its lines redrawn sharply. */
export async function apiEnlarge(
    workspaceId: string,
    pageId: string,
    picture: Blob,
    signal: AbortSignal
): Promise<Blob> {
    const body = new FormData();
    body.append('picture', picture, 'page.png');
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/enlarge`, {
        method: 'POST',
        body,
        signal
    });
    if (!response.ok) throw await failure(response);
    return response.blob();
}

/** The outlines of the panels on a page, in reading order. */
export async function apiFindPanels(workspaceId: string, pageId: string): Promise<Point[][]> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/panels`);
    if (!response.ok) {
        throw await failure(response);
    }
    return (await response.json()).panels;
}

export async function apiSaveLayers(
    workspaceId: string,
    page: Pick<MangaPage, 'pageId' | 'panels' | 'layers'>
): Promise<void> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${page.pageId}/layers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panels: page.panels ?? null, layers: page.layers })
    });
    if (!response.ok) {
        throw await failure(response);
    }
}

/**
 * Runs image inpainting inside speech bubbles on a target page.
 */
export async function apiRunInpainting(workspaceId: string, pageId: string, bubbles: MangaBubble[], borderErosion: number): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/inpaint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            bubbles,
            border_erosion: borderErosion
        })
    });
    if (!response.ok) {
        throw await failure(response);
    }
    return response.json();
}

/**
 * Runs image inpainting inside SFX text zones on a target page.
 */
export async function apiRunSFXInpainting(workspaceId: string, pageId: string, bubbles: MangaBubble[], borderErosion: number): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/inpaint-sfx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            bubbles,
            border_erosion: borderErosion
        })
    });
    if (!response.ok) {
        throw await failure(response);
    }
    return response.json();
}

/**
 * Measures how the page's original sound effects are drawn. Saves nothing.
 */
export async function apiMeasureSfx(workspaceId: string, pageId: string, bubbles: MangaBubble[]): Promise<MeasuredSfx[]> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/sfx-style`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bubbles })
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return (await response.json()).styles;
}

/**
 * Saves current typesetting/typeset configuration properties.
 */
export async function apiSaveTypesetting(workspaceId: string, pageId: string, bubbles: MangaBubble[]): Promise<any> {
    const response = await fetch(`${BACKEND_URL}/api/workspace/${workspaceId}/page/${pageId}/typesetting`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bubbles })
    });
    if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
    }
    return response.json();
}
