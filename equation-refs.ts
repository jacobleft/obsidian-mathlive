import { ViewPlugin, type EditorView } from "@codemirror/view";
import type { StateField } from "@codemirror/state";
import { editorInfoField, type App, type EventRef, type MarkdownFileInfo } from "obsidian";

// Obsidian's declarations resolve the CJS CodeMirror types under ts-loader, while this
// plugin resolves ESM types. Both refer to Obsidian's single runtime StateField.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- ts-loader sees distinct CJS/ESM types.
const fileInfoField = editorInfoField as unknown as StateField<MarkdownFileInfo>;

// Optional integration: Equation Refs owns numbering, including reference filtering and tags.
// Do not import its bundle or calculate a second, potentially different sequence here.
interface EquationNumbers {
	get(path: string, id: string): { text: string; tagged: boolean } | undefined;
	onChange(callback: (path: string | null) => void): EventRef;
	offref(ref: EventRef): void;
}

function equationNumbers(app: App): EquationNumbers | undefined {
	const plugins = (app as App & {
		plugins?: { plugins: Record<string, { numbers?: Partial<EquationNumbers> }> };
	}).plugins;
	const numbers = plugins?.plugins["equation-refs"]?.numbers;
	return numbers && typeof numbers.get === "function" &&
		typeof numbers.onChange === "function" && typeof numbers.offref === "function"
		? numbers as EquationNumbers : undefined;
}

export function equationRefsInMathLive(app: App) {
	return ViewPlugin.fromClass(class {
		private numbers?: EquationNumbers;
		private ref?: EventRef;
		private readonly layoutRef: EventRef;
		private frame: number | null = null;
		private destroyed = false;

		constructor(private readonly view: EditorView) {
			this.layoutRef = app.workspace.on("layout-change", () => this.schedule());
			this.schedule();
		}

		update() {
			this.schedule();
		}

		destroy() {
			this.destroyed = true;
			if (this.frame !== null) this.view.dom.win.cancelAnimationFrame(this.frame);
			if (this.ref) this.numbers?.offref(this.ref);
			app.workspace.offref(this.layoutRef);
		}

		private schedule() {
			if (this.destroyed || this.frame !== null) return;
			this.frame = this.view.dom.win.requestAnimationFrame(() => {
				this.frame = null;
				this.refresh();
			});
		}

		private refresh() {
			const numbers = equationNumbers(app);
			if (numbers !== this.numbers) {
				if (this.ref) this.numbers?.offref(this.ref);
				this.numbers = numbers;
				this.ref = numbers?.onChange(() => this.schedule());
			}
			const path = this.view.state.field(fileInfoField, false)?.file?.path;
			const doc = this.view.state.doc;
			let changed = false;
			for (const field of this.view.contentDOM.querySelectorAll<HTMLElement>(
				".obsidian-mathlive-codemirror-wrapper:not(.inline) > math-field"
			)) {
				const wrapper = field.parentElement!;
				const from = Number(field.dataset.from);
				const to = Number(field.dataset.to);
				let text: string | undefined;
				if (numbers && path && Number.isInteger(from) && Number.isInteger(to) &&
					from >= 2 && to + 2 <= doc.length) {
					const opening = doc.lineAt(from - 2);
					const closing = doc.lineAt(to + 2);
					// Only top-level labelled blocks belong to Equation Refs. Use current buffer
					// positions rather than cached offsets, which can lag behind an edit.
					if (/^ {0,3}$/.test(doc.sliceString(opening.from, from - 2))) {
						let suffix = doc.sliceString(to + 2, closing.to);
						if (!suffix.trim() && closing.number < doc.lines) suffix = doc.line(closing.number + 1).text;
						const id = /^\s*\^([A-Za-z0-9-]+)\s*$/.exec(suffix)?.[1];
						if (id) text = numbers.get(path, id.toLowerCase())?.text;
					}
				}
				const existing = wrapper.querySelector<HTMLElement>(".mathlive-equation-number");
				if (text === undefined) {
					if (existing) {
						existing.remove();
						wrapper.style.removeProperty("--mathlive-equation-number-width");
						changed = true;
					}
				} else if (existing?.textContent !== `(${text})`) {
					const label = existing ?? wrapper.createSpan({ cls: "mathlive-equation-number" });
					label.setText(`(${text})`);
					label.setAttribute("aria-label", `Equation ${text}`);
					wrapper.style.setProperty("--mathlive-equation-number-width", `${Math.max(3, (text.length + 2) * 0.65)}em`);
					changed = true;
				}
			}
			if (changed) this.view.requestMeasure();
		}
	});
}
