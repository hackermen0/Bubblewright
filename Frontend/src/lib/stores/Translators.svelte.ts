/** The translators the user set up, for everything that shows or switches them. */
import {
	loadSettings,
	readyTranslators,
	saveTranslators,
	type TranslationSettings,
	type TranslatorId
} from './TranslationSettings';
import { toasts } from './Toasts.svelte';

class Translators {
	settings = $state<TranslationSettings | null>(null);
	/** Whether the settings window is open. */
	isOpen = $state(false);

	/** Those that could translate right now. */
	get ready() {
		return this.settings ? readyTranslators(this.settings) : [];
	}

	/** The one in use, unless it still needs a key or a model. */
	get current() {
		return this.ready.find(({ id }) => id === this.settings?.translator);
	}

	async load() {
		try {
			await this.take(await loadSettings());
		} catch (error) {
			// Whatever is tried next says that the server isn't answering
			console.error('Could not load the translators:', error);
		}
	}

	/** Shows changed settings. Whoever sets up their first translator wants to use it. */
	async take(updated: TranslationSettings) {
		const hadNone = this.settings !== null && !this.ready.length;
		this.settings = updated;
		const [first] = this.ready;
		if (hadNone && first && !this.current) {
			this.settings = await saveTranslators(updated.translators, first.id);
		}
	}

	async use(id: TranslatorId) {
		if (!this.settings) return;
		try {
			this.settings = await saveTranslators(this.settings.translators, id);
		} catch (error) {
			console.error('Could not switch the translator:', error);
			toasts.error('The translator was not switched. Check that the server is running.');
		}
	}

	/** Whether a translation can start. If nothing is set up for it, this opens the settings. */
	async canTranslate(): Promise<boolean> {
		if (!this.current) await this.load();
		if (!this.settings || this.current) return true;
		this.isOpen = true;
		return false;
	}
}

export const translators = new Translators();
