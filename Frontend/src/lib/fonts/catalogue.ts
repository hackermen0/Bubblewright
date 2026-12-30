/** What the app knows about fonts: those that come with it, and popular ones that users add. */

export interface FontInfo {
	name: string;
	/** What the font file calls itself, where that is something else. */
	alias?: string;
	styleType: string;
	purpose: string;
	tone: string;
}

/** These may be passed on freely, so they are in the project. */
export const INCLUDED: FontInfo[] = [
	{
		name: 'Comic Neue',
		styleType: 'Clean Comic Sans',
		purpose: 'Standard Dialogue',
		tone: 'Neutral / Friendly'
	},
	{
		name: 'Patrick Hand',
		styleType: 'Neat Handwriting',
		purpose: 'Internal Thoughts / Quiet SFX',
		tone: 'Soft / Personal'
	},
	{
		name: 'Covered By Your Grace',
		styleType: 'Narrow Marker Handwriting',
		purpose: 'Side Comments / Mumbling',
		tone: 'Casual / Offhand'
	},
	{
		name: 'Bangers',
		styleType: 'Action SFX Display',
		purpose: 'Shouting / Sound Effects',
		tone: 'Excited / High Impact'
	},
	{
		name: 'Luckiest Guy',
		styleType: 'Heavy Rounded Display',
		purpose: 'Outlined Sound Effects',
		tone: 'Loud / Confident'
	},
	{
		name: 'Permanent Marker',
		styleType: 'Rough Marker',
		purpose: 'Angry Shouting / SFX',
		tone: 'Raw / Aggressive'
	},
	{
		name: 'Reenie Beanie',
		styleType: 'Thin Pen Scrawl',
		purpose: 'Faint Sound Effects / Asides',
		tone: 'Quiet / Hasty'
	},
	{
		name: 'Gochi Hand',
		styleType: 'Rounded Pen',
		purpose: 'Soft Sound Effects',
		tone: 'Light / Playful'
	},
	{
		name: 'Caveat Brush',
		styleType: 'Soft Brush',
		purpose: 'Everyday Sound Effects',
		tone: 'Relaxed / Hand-drawn'
	},
	{
		name: 'Protest Revolution',
		styleType: 'Dry Brush',
		purpose: 'Scratchy Sound Effects',
		tone: 'Tense / Raw'
	},
	{
		name: 'Sedgwick Ave Display',
		styleType: 'Angular Marker',
		purpose: 'Rough Sound Effects',
		tone: 'Restless / Street'
	},
	{
		name: 'Finger Paint',
		styleType: 'Streaky Brush',
		purpose: 'Hand-painted Sound Effects',
		tone: 'Loose / Uneven'
	},
	{
		name: 'East Sea Dokdo',
		styleType: 'Dry Brush',
		purpose: 'Brushed Sound Effects',
		tone: 'Bold / Hand-painted'
	},
	{
		name: 'Knewave',
		styleType: 'Slanted Brush',
		purpose: 'Fast Movement / Impacts',
		tone: 'Fast / Forceful'
	},
	{
		name: 'Chewy',
		styleType: 'Soft Bouncy Display',
		purpose: 'Cute or Hand-drawn Outlined Sound Effects',
		tone: 'Cheerful / Springy'
	},
	{
		name: 'Londrina Solid',
		styleType: 'Narrow Block Letters',
		purpose: 'Long Words in Little Room',
		tone: 'Solid / Plain'
	},
	{
		name: 'Titan One',
		styleType: 'Very Heavy Display',
		purpose: 'Loud Outlined Sound Effects',
		tone: 'Massive / Booming'
	},
	{
		name: 'Sniglet',
		styleType: 'Round Bubble Letters',
		purpose: 'See-through and Bubbly Sound Effects',
		tone: 'Soft / Rounded'
	},
	{
		name: 'Shojumaru',
		styleType: 'Spiky Brush Display',
		purpose: 'Blades / Sharp Shocks',
		tone: 'Sharp / Dramatic'
	},
	{
		name: 'Creepster',
		styleType: 'Dripping Horror Display',
		purpose: 'Horror Sound Effects',
		tone: 'Creepy / Menacing'
	}
];

/** Offered first for sound effects, if they are there: from thin to heavy, then special ones. */
export const FOR_SFX = [
	'Reenie Beanie',
	'Kid Kosmic',
	'Patrick Hand',
	'Gochi Hand',
	'Caveat Brush',
	'Bangers',
	'Badaboom BB',
	'Komika Axis',
	'Chewy',
	'Luckiest Guy',
	'Titan One',
	'Sniglet',
	'Londrina Solid',
	'Knewave',
	'Permanent Marker',
	'Damn Noisy Kids',
	'Sedgwick Ave Display',
	'Protest Revolution',
	'Finger Paint',
	'East Sea Dokdo',
	'Whiz Bang',
	'Shojumaru',
	'Creepster',
	'Feast of Flesh BB'
];

/**
 * These may not be passed on, so users add their own files. The names are the ones that
 * chapters already use.
 */
export const KNOWN: FontInfo[] = [
	{
		name: 'CC Wild Words',
		styleType: 'Comic Serif/Sans Mix',
		purpose: 'Standard Dialogue',
		tone: 'Neutral / Narrative'
	},
	{
		name: 'Manga Temple',
		styleType: 'Classic Manga Sans',
		purpose: 'Standard Dialogue',
		tone: 'Traditional / Narrative'
	},
	{
		name: 'Anime Ace',
		styleType: 'Clean Comic Sans',
		purpose: 'Budget Standard Speech',
		tone: 'Casual / Friendly'
	},
	{
		name: 'Komika Hands',
		alias: 'Komika Hand',
		styleType: 'Clean Dialogue Sans',
		purpose: 'Modern Speech / Thoughts',
		tone: 'Friendly / Energetic'
	},
	{
		name: 'Komika Axis',
		styleType: 'Heavy Rounded Comic',
		purpose: 'Exclamations / Main Dialogue',
		tone: 'Impactful / Confident'
	},
	{
		name: 'Creative Block BB',
		styleType: 'Square Comic Sans',
		purpose: 'Heroic Dialogue / Main Story',
		tone: 'Bold / Energetic'
	},
	{
		name: 'Badaboom BB',
		styleType: 'Action SFX Display',
		purpose: 'Screaming / Sound Effects',
		tone: 'Excited / High Impact'
	},
	{
		name: 'Damn Noisy Kids',
		styleType: 'Jittery SFX',
		purpose: 'Angry Shouting / SFX',
		tone: 'Aggressive / Loud'
	},
	{
		name: 'Feast of Flesh BB',
		styleType: 'Distressed Horror Display',
		purpose: 'Demons / Threatening Speech / SFX',
		tone: 'Scary / Creepy / Menacing'
	},
	{
		name: 'CC Lettering Black',
		styleType: 'Heavy Gothic/Bold',
		purpose: 'Villains / Dark Artifacts',
		tone: 'Menacing / Authoritative'
	},
	{
		name: 'Whiz Bang',
		styleType: 'Jittery / Angular',
		purpose: 'Screaming / Shock',
		tone: 'Panicked / High Energy'
	},
	{
		name: 'Catholic School Girls',
		alias: 'CatholicSchoolGirls BB',
		styleType: 'Chalkboard Handwriting',
		purpose: 'Side Notes / Whispers / Flashbacks',
		tone: 'Cute / Playful'
	},
	{
		name: 'Kid Kosmic',
		styleType: 'Blocky Comic Handwriting',
		purpose: 'Internal Thoughts / Child Characters',
		tone: 'Whimsical / Innocent'
	},
	{
		name: 'Augie',
		styleType: 'Handwriting',
		purpose: 'Internal Monologue',
		tone: 'Intimate / Reflective'
	}
];

/** One file of a font. */
export interface FontFile {
	weight: number;
	style: 'normal' | 'italic';
	/** What Photoshop calls it. */
	postscript: string;
}

const only = (postscript: string): FontFile[] => [{ weight: 400, style: 'normal', postscript }];

/** The files of the included fonts. */
export const INCLUDED_FILES: Record<string, FontFile[]> = {
	'Comic Neue': [
		{ weight: 400, style: 'normal', postscript: 'ComicNeue-Regular' },
		{ weight: 700, style: 'normal', postscript: 'ComicNeue-Bold' },
		{ weight: 400, style: 'italic', postscript: 'ComicNeue-Italic' },
		{ weight: 700, style: 'italic', postscript: 'ComicNeue-BoldItalic' }
	],
	'Patrick Hand': only('PatrickHand-Regular'),
	'Covered By Your Grace': only('CoveredByYourGrace'),
	Bangers: only('Bangers-Regular'),
	'Luckiest Guy': only('LuckiestGuy-Regular'),
	'Permanent Marker': only('PermanentMarker-Regular'),
	'Reenie Beanie': only('ReenieBeanie'),
	'Gochi Hand': only('GochiHand-Regular'),
	'Caveat Brush': only('CaveatBrush-Regular'),
	'Protest Revolution': only('ProtestRevolution-Regular'),
	'Sedgwick Ave Display': only('SedgwickAveDisplay-Regular'),
	'Finger Paint': only('FingerPaint-Regular'),
	'East Sea Dokdo': only('EastSeaDokdo-Regular'),
	Knewave: only('Knewave-Regular'),
	Chewy: only('Chewy-Regular'),
	'Londrina Solid': only('LondrinaSolid-Black'),
	'Titan One': only('TitanOne'),
	Sniglet: only('Sniglet-ExtraBold'),
	Shojumaru: only('Shojumaru-Regular'),
	Creepster: only('Creepster-Regular')
};

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The name used for a font, whatever spelling its file has: "BadaBoom BB" is "Badaboom BB". */
export function knownName(family: string): string {
	const same = (name?: string) => name !== undefined && plain(name) === plain(family);
	const font = [...INCLUDED, ...KNOWN].find(({ name, alias }) => same(name) || same(alias));
	return font?.name ?? family;
}

export function infoOf(name: string): FontInfo | undefined {
	return [...INCLUDED, ...KNOWN].find((font) => font.name === name);
}
