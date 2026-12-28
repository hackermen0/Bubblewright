/** Asks before something is done, in place of the browser's own window. See QuestionDialog.svelte. */

export interface Question {
	title: string;
	/** What will happen. */
	text: string;
	/** What the button that goes on says. */
	action: string;
	/** Whether it can't be undone. */
	isDangerous?: boolean;
}

class Questions {
	open = $state<Question | null>(null);
	private resolve: ((answer: boolean) => void) | null = null;

	/** Returns whether the user wants to go on. */
	ask(question: Question): Promise<boolean> {
		this.answer(false);
		this.open = question;
		return new Promise((resolve) => (this.resolve = resolve));
	}

	answer(answer: boolean) {
		this.open = null;
		this.resolve?.(answer);
		this.resolve = null;
	}
}

export const questions = new Questions();
export const ask = (question: Question) => questions.ask(question);
