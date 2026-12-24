// Browser smoke test for the whole product flow. Needs a fresh database:
//   rm -rf data && npm run build && npm start   (in another terminal)
//   npm run test:e2e
// Uses your installed Chrome (set CHROME_PATH if it lives elsewhere) and saves screenshots to docs/screenshots.
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const SHOTS = new URL("../docs/screenshots", import.meta.url).pathname;
const FIX = new URL("./fixtures", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", headless: true });
const errors = [];
const ok = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); console.log("✓", msg); };

async function session(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(BASE + "/login");
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.waitForURL(BASE + "/");
  return page;
}
// TipTap moves focus on the next frame; wait for it so typed keys don't land in the previous control.
const editorFocused = (page) => page.waitForFunction(() => document.activeElement?.classList.contains("tiptap"));
const saved = (page) => page.getByRole("status").filter({ hasText: "All changes saved" }).waitFor({ timeout: 8000 });

// --- Alice: create + format + rename
const alice = await session("Alice");
await alice.getByText("Welcome to Ajaia Docs").waitFor();
await alice.screenshot({ path: `${SHOTS}/01-documents-alice.png` });
await alice.getByRole("button", { name: "+ New document" }).click();
await alice.waitForURL(/\/doc\//);
const title = alice.getByLabel("Document title");
ok(await title.evaluate((el) => el.selectionEnd - el.selectionStart > 0), "new doc title is pre-selected for renaming");
await title.fill("Q1 Launch Plan");
await title.press("Enter");
await editorFocused(alice);
await alice.getByLabel("Text style").selectOption("h2");
await editorFocused(alice);
await alice.keyboard.type("Goals");
await alice.keyboard.press("Enter");
await alice.getByRole("button", { name: "Bold (Ctrl+B)" }).click();
await alice.keyboard.type("Bold");
await alice.getByRole("button", { name: "Bold (Ctrl+B)" }).click();
await alice.keyboard.type(" ");
await alice.getByRole("button", { name: "Italic (Ctrl+I)" }).click();
await alice.keyboard.type("italic");
await alice.getByRole("button", { name: "Italic (Ctrl+I)" }).click();
await alice.keyboard.type(" ");
await alice.getByRole("button", { name: "Underline (Ctrl+U)" }).click();
await alice.keyboard.type("underlined");
await alice.getByRole("button", { name: "Underline (Ctrl+U)" }).click();
await alice.keyboard.press("Enter");
await alice.getByRole("button", { name: "Bulleted list" }).click();
await alice.keyboard.type("Ship editor\nShip sharing");
await alice.keyboard.press("Enter");
await alice.keyboard.press("Enter");
await alice.getByRole("button", { name: "Numbered list" }).click();
await alice.keyboard.type("First\nSecond");
await saved(alice);
await alice.screenshot({ path: `${SHOTS}/02-editor-formatting.png` });
const docUrl = alice.url();

await alice.reload();
await saved(alice).catch(() => {});
const html = await alice.locator(".tiptap").innerHTML();
ok((await alice.getByLabel("Document title").inputValue()) === "Q1 Launch Plan", "rename persisted after refresh");
for (const tag of ["<h2>", "<strong>", "<em>", "<u>", "<ul>", "<ol>"]) ok(html.includes(tag), `${tag} survives refresh`);

// --- Export: Markdown download and the print (PDF) layout
await alice.getByRole("button", { name: "Export ▾" }).click();
const [download] = await Promise.all([alice.waitForEvent("download"), alice.getByRole("menuitem", { name: /Markdown/ }).click()]);
ok(download.suggestedFilename() === "Q1 Launch Plan.md", "markdown export uses the doc title as filename");
const md = await (await import("node:fs/promises")).readFile(await download.path(), "utf8");
for (const piece of ["# Q1 Launch Plan", "## Goals", "**Bold**", "_italic_", "<u>underlined</u>", "- Ship editor", "1. First"]) {
  ok(md.includes(piece), `markdown export contains ${piece}`);
}
await alice.emulateMedia({ media: "print" });
ok(!(await alice.locator(".toolbar").isVisible()) && !(await alice.locator(".topbar").isVisible()), "print layout hides the app chrome");
await alice.screenshot({ path: `${SHOTS}/09-print-pdf-layout.png`, fullPage: false });
await alice.emulateMedia({ media: "screen" });

// --- Version history: a second editing session, then restore the earlier state
await alice.locator(".tiptap").click();
await alice.keyboard.press("Control+End");
await alice.keyboard.press("Enter");
await alice.keyboard.press("Enter");
await alice.keyboard.type("Draft note to undo");
await saved(alice);
await alice.getByRole("button", { name: "History" }).click();
const panel = alice.getByRole("complementary", { name: "Version history" });
await panel.locator("button.history-item").first().click();
await panel.getByRole("button", { name: "Restore this version" }).waitFor();
const earlier = await panel.locator(".history-preview").innerText();
ok(!earlier.includes("Draft note to undo"), "history preview shows the earlier version");
await alice.screenshot({ path: `${SHOTS}/10-version-history.png` });
alice.once("dialog", (d) => d.accept());
await panel.getByRole("button", { name: "Restore this version" }).click();
await panel.getByRole("button", { name: "← All versions" }).waitFor({ state: "detached" });
ok(!(await alice.locator(".tiptap").innerText()).includes("Draft note to undo"), "restore puts the earlier version back in the editor");
// The list reloads after a restore; wait for it rather than counting the stale one.
await panel.locator("button.history-item").nth(1).waitFor({ timeout: 10000 });
ok(true, "the replaced version is kept in history");
await alice.getByRole("button", { name: "Close history" }).click();
await alice.locator(".tiptap h2").click();
await alice.keyboard.press("End");
await alice.keyboard.type(" and milestones");
await saved(alice);
ok(true, "editing and saving still work after a restore (no false conflict)");

// --- Share with Bob as viewer
await alice.getByRole("button", { name: "Share" }).click();
await alice.getByPlaceholder("Add people by email").fill("nobody@ajaia.dev");
await alice.getByRole("dialog").getByRole("button", { name: "Share" }).click();
await alice.getByText("No user found with email nobody@ajaia.dev").waitFor();
ok(true, "unknown email shows a clear error");
await alice.getByPlaceholder("Add people by email").fill("bob@ajaia.dev");
await alice.getByLabel("Access level").selectOption("viewer");
await alice.getByRole("dialog").getByRole("button", { name: "Share" }).click();
await alice.getByRole("dialog").getByText("Bob Smith").waitFor();
await alice.screenshot({ path: `${SHOTS}/03-share-dialog.png` });
await alice.keyboard.press("Escape");

// --- Bob: sees shared docs, read-only on Q1
const bob = await session("Bob");
await bob.getByText("Q1 Launch Plan").waitFor();
ok(await bob.locator(".doc-row", { hasText: "Q1 Launch Plan" }).getByText("View only").isVisible(), "Bob sees Q1 as View only in Shared with me");
ok(await bob.locator(".doc-row", { hasText: "Welcome to Ajaia Docs" }).getByText("Can edit").isVisible(), "Bob sees welcome doc as Can edit");
await bob.screenshot({ path: `${SHOTS}/04-documents-bob-shared.png` });
await bob.goto(docUrl);
await bob.getByText("You have view-only access").waitFor();
ok(!(await bob.locator(".toolbar").count()), "viewer gets no toolbar");
ok((await bob.locator(".tiptap").getAttribute("contenteditable")) === "false", "viewer editor is not editable");
await bob.screenshot({ path: `${SHOTS}/05-viewer-readonly.png` });

// --- Carol: can't open Alice's doc
const carol = await session("Carol");
await carol.goto(docUrl);
await carol.getByText("Document not found").waitFor();
ok(true, "unshared user gets Document not found");

// --- Import: md, docx, unsupported
await carol.goto(BASE + "/");
await carol.locator('input[type=file]').setInputFiles(`${FIX}/meeting-notes.md`);
await carol.waitForURL(/\/doc\//);
await carol.getByText("Action items").waitFor();
ok((await carol.getByLabel("Document title").inputValue()) === "meeting-notes", "md import creates titled doc");
ok((await carol.locator(".tiptap ol li").count()) === 2, "md numbered list preserved");
await carol.screenshot({ path: `${SHOTS}/06-imported-markdown.png` });
await carol.goto(BASE + "/");
await carol.locator('input[type=file]').setInputFiles(`${FIX}/vendor-review.docx`);
await carol.waitForURL(/\/doc\//);
await carol.locator(".tiptap h1", { hasText: "Vendor review" }).waitFor();
ok(await carol.locator(".tiptap strong", { hasText: "Decision" }).isVisible(), "docx heading + bold preserved");
await carol.goto(BASE + "/");
await carol.locator('input[type=file]').setInputFiles(`${FIX}/unsupported.png`);
await carol.getByText(/Unsupported file type/).waitFor();
ok(true, "unsupported upload shows a helpful error");

// --- Conflict: Alice and Bob both edit the welcome doc
await bob.goto(BASE + "/");
await bob.getByText("Welcome to Ajaia Docs").click();
await bob.waitForURL(/\/doc\//);
const welcomeUrl = bob.url();
await alice.goto(welcomeUrl);
await alice.locator(".tiptap").waitFor();
await bob.locator(".tiptap h1").click();
await bob.keyboard.press("End");
await bob.keyboard.type(" (Bob was here)");
await saved(bob);
await alice.locator(".tiptap h1").click();
await alice.keyboard.press("End");
await alice.keyboard.type(" (Alice too)");
await alice.getByText("Someone else saved a newer version").waitFor({ timeout: 8000 });
ok(true, "stale save shows a conflict banner instead of overwriting");
await alice.screenshot({ path: `${SHOTS}/07-conflict.png` });
await alice.getByRole("button", { name: "Reload" }).click();
await alice.locator(".tiptap h1", { hasText: "Bob was here" }).waitFor();
ok(true, "reload shows the other person's changes");

// --- Mobile layout
const m = await browser.newContext({ viewport: { width: 390, height: 800 } });
const mp = await m.newPage();
await mp.goto(BASE + "/login");
await mp.screenshot({ path: `${SHOTS}/08-login.png` });

// HTTP 4xx responses from the negative checks above show up as console errors; only page errors matter.
const pageErrors = errors.filter((e) => !e.includes("Failed to load resource"));
console.log(pageErrors.length ? pageErrors : "✓ no JavaScript errors");
if (pageErrors.length) process.exitCode = 1;
await browser.close();
