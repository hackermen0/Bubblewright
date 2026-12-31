/** Reads and changes the translation settings. The server never sends an API key back. */
import { BACKEND_URL } from '$lib/config';

export interface TranslationModel {
	id: string;
	name: string;
	about: string;
	free_tier: boolean;
	/** The least thinking the model allows. Thinking is charged as output. */
	thinking: string;
	/** US dollars per million tokens. */
	input_price: number;
	output_price: number;
}

/**
 * "built_in" is a model that Bubblewright runs by itself, and "local" one in Ollama, LM Studio or a
 * similar program.
 */
export type TranslatorId = 'gemini' | 'built_in' | 'local';

export interface BuiltInChoice {
	/** The id of a model, or "own" for a file of the user. */
	model: string;
	file: string;
	send_image: boolean;
}

export interface LocalChoice {
	address: string;
	model: string;
	send_image: boolean;
}

export interface LocalModel {
	id: string;
	name: string;
	/** Null if the program doesn't say. */
	sees_images: boolean | null;
	/** It is listed there, but runs on servers of the company behind the program. */
	in_the_cloud: boolean;
}

/** A program that runs models, such as Ollama. */
export interface LocalServer {
	name: string;
	address: string;
	on_this_computer: boolean;
	models: LocalModel[];
}

export interface TestResult {
	ok: boolean;
	message: string;
}

/** Changes or tests something in the settings window, which shows how it went. */
export type Run = (
	kind: 'saving' | 'testing',
	action: () => Promise<TranslationSettings | TestResult | void>
) => Promise<void>;

export interface TranslationSettings {
	/** Those the user picked, though they may still need a key or a model. */
	translators: TranslatorId[];
	/** The one in use. */
	translator: TranslatorId;
	/** `name` is the model without the folders of its file. */
	local: LocalChoice & { name: string };
	/** `sees_page` is false for a model without its image part, whatever the user wants. */
	built_in: BuiltInChoice & { name: string; sees_page: boolean; is_ready: boolean };
	/** The key saved in the app, which is used before the one from .env. */
	saved_key: { ending: string } | null;
	/** `can_delete` is false for a system variable, which only the user can remove. */
	env_key: { ending: string; place: string; can_delete: boolean } | null;
	/** The saved key was encrypted by another account or computer. */
	key_is_unreadable: boolean;
	/** Whether this system can encrypt saved keys. */
	encrypts_keys: boolean;
	stored_in: string;
	model: string;
	send_image: boolean;
	half_price: boolean;
	models: TranslationModel[];
	prices_checked: string;
}

/** What this computer has used. */
export interface TranslationUsage {
	month: { requests: number; tokens: number; dollars: number; requests_without_price: number };
	/** The latest translations, newest first. */
	recent: {
		at: string;
		chapter: string;
		page: string;
		model: string;
		/** Whether the page image was sent. Missing for translations from before this was noted. */
		image?: boolean;
		texts: number;
		/** Texts without an answer. */
		skipped: number;
		tokens: number;
		/** 0 for local models, and null when the price is not known. */
		dollars: number | null;
		half_price: boolean;
		/** How long a local model took. */
		seconds?: number;
		/** Texts a local model refused. They are among the skipped ones. */
		refused?: number;
	}[];
}

export async function request<T>(method: string, path = '', body?: unknown): Promise<T> {
	const response = await fetch(`${BACKEND_URL}/api/settings/translation${path}`, {
		method,
		headers: body ? { 'Content-Type': 'application/json' } : undefined,
		body: body ? JSON.stringify(body) : undefined
	});
	if (!response.ok) {
		const { detail } = await response.json().catch(() => ({}));
		throw new Error(
			typeof detail === 'string' ? detail : `Server responded with status ${response.status}`
		);
	}
	return response.json();
}

export const loadSettings = () => request<TranslationSettings>('GET');
export const loadUsage = () => request<TranslationUsage>('GET', '/usage');
export const saveKey = (key: string) =>
	request<TranslationSettings>('PUT', '/key', { api_key: key });
export const deleteKey = (which: 'saved' | 'env') =>
	request<TranslationSettings>('DELETE', which === 'saved' ? '/key' : '/env-key');
export const savePreferences = (preferences: {
	model: string;
	send_image: boolean;
	half_price: boolean;
}) => request<TranslationSettings>('PUT', '', preferences);
export const testTranslator = (translator: TranslatorId) =>
	request<TestResult>('POST', '/test', { translator });
export const saveTranslators = (translators: TranslatorId[], translator: TranslatorId) =>
	request<TranslationSettings>('PUT', '/translators', { translators, translator });
export const saveLocal = (choice: LocalChoice) =>
	request<TranslationSettings>('PUT', '/local', choice);
export const saveBuiltIn = (choice: BuiltInChoice) =>
	request<TranslationSettings>('PUT', '/built-in', choice);
/** The programs that run models at this address, or without one, on this computer. */
export const findServers = async (address = ''): Promise<LocalServer[]> =>
	(await request<{ servers: LocalServer[] }>('POST', '/local/servers', { address })).servers;

export interface Translator {
	id: TranslatorId;
	name: string;
	isLocal: boolean;
	/** Whether it gets the page image. */
	seesPage: boolean;
}

/** Those that can start right away: Gemini with a key, and local models that were chosen. */
export function readyTranslators(settings: TranslationSettings): Translator[] {
	const { translators, local, built_in } = settings;
	const ready: Translator[] = [];
	if (translators.includes('gemini') && (settings.saved_key || settings.env_key)) {
		ready.push({ id: 'gemini', name: 'Gemini', isLocal: false, seesPage: settings.send_image });
	}
	if (translators.includes('built_in') && built_in.is_ready) {
		const { name, sees_page } = built_in;
		ready.push({ id: 'built_in', name, isLocal: true, seesPage: sees_page });
	}
	if (translators.includes('local') && local.model) {
		ready.push({ id: 'local', name: local.name, isLocal: true, seesPage: local.send_image });
	}
	return ready;
}

/** The end of a sentence about what is sent: what that costs, if it is known. */
export function forHowMuch(dollars: number | null, halfPrice: boolean, digits: number): string {
	if (dollars === null) return '';
	if (dollars === 0) return ', for free';
	const cents = `${(dollars * 100).toFixed(digits)}¢`;
	return `, for about ${cents} on a paid key${halfPrice ? ' at half price' : ''}`;
}

// Average tokens for one page of a 7-page chapter, measured with Gemini Helium.
const PAGE_TOKENS = {
	text: { input: 270, output: 80 },
	image: { input: 1400, output: 80 }
};
/** Roughly what "low" thinking adds to a page. */
const THINKING_TOKENS = 500;

/** Such as "0.14¢" or "$1.20". */
export function money(dollars: number): string {
	return dollars < 1 ? `${(dollars * 100).toFixed(2)}¢` : `$${dollars.toFixed(2)}`;
}

/** Rough cost of translating a page on a paid key. */
export function pageCost(model: TranslationModel, withImage: boolean, halfPrice: boolean): string {
	const tokens = PAGE_TOKENS[withImage ? 'image' : 'text'];
	const output = tokens.output + (model.thinking === 'minimal' ? 0 : THINKING_TOKENS);
	const dollars = (tokens.input * model.input_price + output * model.output_price) / 1e6;
	return money(halfPrice ? dollars / 2 : dollars);
}
