# How I used AI on this project

## Tools

- **Claude Code** (Claude Opus 5.5) in VS Code. I used it as a pair programmer that could also run commands: writing code, running tests, starting the server and driving a real browser.
- No other AI tools.

## Where it saved me real time

- **Boilerplate.** Express setup, the database schema, the typed API client, form state, CSS. None of it is hard, but it takes hours by hand and minutes with AI.
- **Tests.** Once I'd decided which cases mattered (the owner/editor/viewer/no-access rules, stale saves, script injection), it wrote the Supertest cases quickly, and they all passed on the first run.
- **Browser testing.** It wrote a Playwright script that signs in as three users in Chrome, clicks through the whole app and takes screenshots. Building that by hand would have taken me longer than the feature itself, and it's the reason I trust the sharing flow.
- **Deploy debugging.** It read Vercel's function logs, found the cause of the crash (below) within minutes, and did the move from SQLite to Postgres when I chose Vercel as the host.

## What I changed or said no to

- **Scope.** Live co-editing (Yjs and WebSockets) is the obvious "Google Docs" feature. I decided against it for this timebox and went with a version number on each doc instead. That stops people overwriting each other's work, which is the part that actually hurts.
- **How content is stored.** Storing TipTap's JSON was an option. I went with HTML because the `.docx`/`.md` importers produce HTML and it makes export easy later. The catch is that HTML can carry scripts, so I made sure every write goes through a server-side allowlist, and added a test that tries to sneak in `<script>` and `onclick`.
- **404 instead of 403** for docs you can't access, so nobody can check whether a document exists by guessing IDs.
- **Version choices.** The newest TypeScript is a major rewrite, so I stayed on TypeScript 5.9, which I know is stable, instead of taking whatever was newest.
- **A test that failed for the wrong reason.** On the second run the browser test said the rename wasn't saved. Instead of adding a sleep and moving on, I looked at what the database actually stored: `"Q1 Launch PlanGo"`. TipTap moves focus a frame late, so the script's first letters landed in the title box. It was a test timing issue, not an app bug (people can't type that fast), so the fix was to wait until the editor has focus. No random delays.
- **A quick fix I didn't take.** The first Vercel deploy crashed: `sanitize-html` (CommonJS) loads `htmlparser2` (ESM-only), and Vercel's loader won't do that. The fast fix was to downgrade `sanitize-html`. Before shipping, I ran `npm audit`. The older version pulls in three high-severity denial-of-service bugs with deeply nested HTML, and this sanitizer runs on every file users upload. So I undid the downgrade and bundled the API with esbuild instead. That kept the patched versions, and `npm audit` reports 0 vulnerabilities.
- **Testing the real thing.** Before deploying, I ran the bundled function by itself, in an empty folder with no `node_modules`, against the real Neon database. That's the same file Vercel runs, so a missing dependency would have shown up here first.
- **How often to save history.** The obvious version was "snapshot on every save", but autosave fires every second or so, which would make the history useless. I went with keeping at most one snapshot per 5 minutes, and always one before a restore, so restoring can be undone. When the browser test first found no history entries, I checked why rather than loosening the test. It was correct behaviour: a doc typed in one go is a single save, and an empty new doc isn't worth keeping. So I changed the test to do a second editing session, like a real user would.
- **Small cleanups.** I removed a share-dialog callback that nothing used, and lazy-loaded the editor so the login and dashboard pages load about 60% less JavaScript.

## How I checked the work

I didn't take "done" from the AI on trust. Each piece had to prove itself:

1. **The API** had to pass the tests, and I also called it by hand with `curl` (sign in, list docs, import a Markdown file that contains a `<script>` tag, send an empty title) to see the real responses.
2. **The UI** had to pass the browser test as Alice, Bob and Carol: format text, refresh, check that the HTML still has `<strong>`, `<u>`, `<ol>` and so on, share as a viewer, confirm the viewer can't type, confirm Carol gets "not found", import `.md` and `.docx`, upload a `.png` and see a helpful error, and have two people edit at once to trigger the conflict message.
3. **UX** I checked by looking at the screenshots myself, not just trusting that the selectors passed.
4. **The deployment** had to pass the same browser test against the live Vercel URL, not just the dev server. The first run against a brand-new deploy timed out once. I couldn't reproduce it in three more runs and the logs showed no errors, so I've noted it rather than hiding it. Afterwards I reset the live database to the clean demo data.
5. **TypeScript strict mode** passes on everything.

## What I took away from it

AI was great at the parts with a clear right answer: wiring, boilerplate, tests once the cases were known, and reading error logs. The decisions that shaped the product were still mine: what to cut, how to store content safely, how conflicts should behave, and what to say to the user when something goes wrong. The most useful habit was making the AI prove things by running them, instead of just saying they were done.
