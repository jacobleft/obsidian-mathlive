// Run against the actual Equation Refs build, without adding a runtime dependency:
// EQUATION_REFS_PLUGIN_DIR=/path/to/equation-refs DISPLAY=mac node node_modules/@playwright/test/cli.js test --config=playwright.config.mjs tests/e2e/equation-refs.spec.mjs
import fs from "node:fs";
import path from "node:path";
import { blockField, blockWidget, clickWidgetButton, expect, focusField, noteText, test } from "./fixtures.mjs";

const pluginDir = process.env.EQUATION_REFS_PLUGIN_DIR;
test.skip(!pluginDir, "Set EQUATION_REFS_PLUGIN_DIR to an Equation Refs installation");

test.beforeEach(async ({ page }) => {
	const files = Object.fromEntries(["manifest.json", "main.js", "styles.css"].map((name) => [name, fs.readFileSync(path.join(pluginDir, name), "utf8")]));
	await page.evaluate(async (files) => {
		const app = window.app;
		if (!app.plugins.manifests["equation-refs"]) {
			const dir = `${app.vault.configDir}/plugins/equation-refs`;
			await app.vault.adapter.mkdir(dir);
			for (const [name, text] of Object.entries(files)) await app.vault.adapter.write(`${dir}/${name}`, text);
			await app.plugins.loadManifests();
		}
		await app.plugins.enablePlugin("equation-refs");
	}, files);
});

const labels = (page) => page.locator(".cm-content .mathlive-equation-number");
const fields = (page) => page.locator(".cm-content .obsidian-mathlive-codemirror-wrapper:not(.inline) > math-field");
async function setSource(page, source) {
	await page.evaluate(async (source) => {
		const view = window.app.workspace.activeEditor;
		view.editor.setValue(source);
		view.editor.setCursor({ line: 0, ch: 0 });
		await view.save();
	}, source);
}

test("numbered display fields use Equation Refs labels and leave other formulas unnumbered", async ({ page }) => {
	const source = "Intro $a$.\n\n$$\nx=1\n$$\n^first\n\n$$y=2$$\n^second\n\n$$z=3$$\n^unused\n\n$$q=4\\notag$$\n^suppressed\n\n[[#^first]] [[#^second]] [[#^suppressed]]";
	await setSource(page, source);
	await expect(fields(page)).toHaveCount(4);
	await expect(labels(page)).toHaveText(["(1)", "(2)"]);
	await expect(page.locator(".cm-content .obsidian-mathlive-codemirror-wrapper.inline .mathlive-equation-number")).toHaveCount(0);
	const gaps = await labels(page).evaluateAll((items) => items.map((label) => {
		const field = label.parentElement.querySelector("math-field").getBoundingClientRect();
		const buttons = label.parentElement.querySelector(".obsidian-mathlive-widget-buttons").getBoundingClientRect();
		return { field: label.getBoundingClientRect().left - field.right, buttons: label.getBoundingClientRect().left - buttons.right };
	}));
	for (const gap of gaps) {
		expect(gap.field).toBeGreaterThanOrEqual(0);
		expect(gap.buttons).toBeGreaterThanOrEqual(0);
	}
	expect(await noteText(page)).toBe(source);
});

test("reference changes and source shifts update and remove numbers", async ({ page }) => {
	const equations = "$$x$$\n^first\n\n$$y$$\n^second\n\n";
	await setSource(page, equations + "[[#^first]] [[#^second]]");
	await expect(labels(page)).toHaveText(["(1)", "(2)"]);
	await setSource(page, "New paragraph.\n\n" + equations + "[[#^second]]");
	await expect(labels(page)).toHaveText(["(1)"]);
	await expect(fields(page).nth(0).locator("..").locator(".mathlive-equation-number")).toHaveCount(0);
	await expect(fields(page).nth(1).locator("..").locator(".mathlive-equation-number")).toHaveText("(1)");
	await setSource(page, "New paragraph.\n\n" + equations);
	await expect(labels(page)).toHaveCount(0);
});

test("manual tags use the Equation Refs label without changing the note", async ({ page }) => {
	const source = "$$x\\tag{A.1}$$\n^manual\n\n[[#^manual]]";
	await setSource(page, source);
	await expect(labels(page)).toHaveText(["(A.1)"]);
	expect(await noteText(page)).toBe(source);
});

test("numbered formulas remain editable and their direct conversion button remains clickable", async ({ page }) => {
	await setSource(page, "$$x$$\n^first\n\n[[#^first]]");
	await expect(labels(page)).toHaveText(["(1)"]);
	await focusField(blockField(page));
	await page.keyboard.press("End");
	await page.keyboard.type("+y");
	await expect.poll(() => noteText(page)).toContain("x+y");
	await expect(labels(page)).toHaveText(["(1)"]);
	await clickWidgetButton(blockWidget(page), "Convert to inline math");
	await expect(labels(page)).toHaveCount(0);
	await expect.poll(() => noteText(page)).toContain("$x+y$");
	await expect.poll(() => noteText(page)).toContain("^first");
});

test("Equation Refs can be disabled and re-enabled while MathLive stays editable", async ({ page }) => {
	await setSource(page, "$$x$$\n^first\n\n[[#^first]]");
	await expect(labels(page)).toHaveText(["(1)"]);
	await page.evaluate(async () => { await window.app.plugins.disablePlugin("equation-refs"); });
	await expect(labels(page)).toHaveCount(0);
	await expect(blockField(page)).toBeVisible();
	await page.evaluate(async () => { await window.app.plugins.enablePlugin("equation-refs"); });
	await expect(labels(page)).toHaveText(["(1)"]);
});

test("native Reading View keeps a single number and switching back restores the editable label", async ({ page }) => {
	await setSource(page, "$$x$$\n^first\n\n[[#^first]]");
	await expect(labels(page)).toHaveText(["(1)"]);
	await page.evaluate(async () => { await window.app.workspace.activeLeaf.setViewState({ type: "markdown", state: { file: "Test.md", mode: "preview" } }); });
	await expect(page.locator(".markdown-preview-view mjx-container[data-eq-number='(1)']")).toHaveCount(1);
	await expect(labels(page)).toBeHidden();
	await page.evaluate(async () => { await window.app.workspace.activeLeaf.setViewState({ type: "markdown", state: { file: "Test.md", mode: "source", source: false } }); });
	await expect(labels(page)).toHaveText(["(1)"]);
});
