import type { LayerSettings } from '$lib/layers/tree';
import { fonts } from './Fonts.svelte';

export interface Point {
    x: number;
    y: number;
}

/** A point on the line the letters are set along, with the letters' size there. */
export interface SfxSpinePoint {
    x: number;
    y: number;
    size: number;
}

/** One letter of a sound effect that the user moved, turned or resized. */
export interface SfxLetterChange {
    /** Which letter of the word it is, counted from 0. */
    at: number;
    /** How far it was moved, in page pixels while the word has its first size and is not turned. */
    x: number;
    y: number;
    /** Degrees, clockwise. */
    turn: number;
    scale: number;
}

/** How a sound effect is drawn, as measured from the Japanese one. Lengths in page pixels. */
export interface SfxStyle {
    fill: 'solid' | 'tone' | 'hollow' | 'clear';
    /** Grey of the fill, 0 black to 255 white. */
    tone: number;
    /** Distance between screentone dots, 0 for an even grey. */
    dotPitch: number;
    /** What a clear fill does to the art seen through it: -1 white, 0 nothing, 1 black. */
    tint?: number;
    outline: number;
    /** Width of the white band around the letters. */
    edge: number;
    stroke: number;
    /** 0 clean to 1 ragged. */
    roughness: number;
    /** What rough edges look like. */
    edges?: 'wavy' | 'torn' | 'brush';
    /** Degrees, clockwise. */
    tilt: number;
    vertical: boolean;
    /** Relative to the top left of the region's bounding box. */
    spine: SfxSpinePoint[];
    arrange?: 'auto' | 'stacked' | 'rotated' | 'across';
    scale?: number;
    /** Extra room between letters, as a share of their height. */
    spacing?: number;
    /** Extra degrees the whole word is turned by, clockwise. */
    turn?: number;
    /** Bend of the word, from -1 to 1; above 0 the ends of a level word drop. */
    curve?: number;
    /** Length of the word compared to its usual one. */
    stretch?: number | null;
    /** How much larger the last letter is than the middle of the word: 0.5 is half as large again, below 0 it is smaller. */
    grow?: number | null;
    /** Letters changed by hand, and the word they were in, to find them again after it was edited. */
    letters?: { word: string[]; changes: SfxLetterChange[] } | null;
    /** Whether all letters are capitals, or only the first of each word. */
    capitals?: 'all' | 'first';
}

export interface TypesetStyle {
    fontSize: number;
    fontFamily: string;
    fontWeight: string | number;
    fontColor: string;
    offsetX: number;
    offsetY: number;
    lineHeight: number;
    textAlign: 'center' | 'left' | 'right';
    letterSpacing: number;
    autoFit: boolean;
    fontStyle?: 'normal' | 'italic';
    writingMode?: 'horizontal' | 'vertical';
    /** Degrees the text is turned by, clockwise. Sound effects have their own. */
    tilt?: number | null;
    outline?: boolean;
    outlineColor?: string;
    outlineWidth?: number;
    /** Whether text over the artwork may be wider than its region; unset, if it is sized automatically. */
    spread?: boolean | null;
    /** Set for sound effects lettered in the style of the original. */
    sfx?: SfxStyle | null;
}

export const DEFAULT_TYPESET_STYLE: TypesetStyle = {
    fontSize: 16,
    /** The usual font for manga if the user has added it, or else a free one. */
    get fontFamily() {
        return fonts.first('CC Wild Words', 'Comic Neue');
    },
    fontWeight: 'normal',
    fontColor: '#000000',
    offsetX: 0,
    offsetY: 0,
    lineHeight: 1.2,
    textAlign: 'center',
    letterSpacing: 0.5,
    autoFit: true,
    fontStyle: 'normal',
    writingMode: 'horizontal',
    outline: false,
    outlineColor: '#ffffff',
    outlineWidth: 2
};

export interface MangaBubble {
    id: number;
    points: Point[];
    ja_text: string;
    en_text: string;
    typeset?: TypesetStyle;
    is_sfx?: boolean;
    /** The character the user chose, or '' for none. Not set while it is what was found. */
    speaker?: string | null;
}

export type TypesettingTool = 'select' | 'drag' | 'letters' | 'text' | 'edit' | 'delete';
export type MagicTool = 'magic-eraser' | 'magic-restore';
export type RedrawingTool = 'pan' | 'eraser' | 'restore' | 'heal' | 'clone' | MagicTool;

/** A picture that a magic brush made, and where it goes on the page. */
export interface Patch {
    url: string;
    x: number;
    y: number;
}

export interface RedrawingStroke {
    points: Point[];
    brushSize: number;
    brushColor: string;
    type: Exclude<RedrawingTool, 'pan'>;
    hardness?: number;
    sourceMode?: 'auto' | 'manual';
    sourceAnchor?: Point | null;
    deltaX?: number;
    deltaY?: number;
    /** What a magic brush changed. */
    patch?: Patch | null;
}

/** One picture of a page, as its corners. They are in reading order. */
export interface MangaPanel {
    id: number;
    points: Point[];
}

export interface MangaPage {
    pageId: string;
    originalFilename: string;
    originalUrl: string;
    inpaintedUrl: string | null;
    bubbles: MangaBubble[];
    detected: boolean;
    redrawingStrokes: RedrawingStroke[];
    /** Not set until they were looked for. */
    panels?: MangaPanel[];
    layers: LayerSettings;
    /** In pixels, once the page was shown. */
    size?: { width: number; height: number };
}
