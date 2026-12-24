# Architecture note

## The short version

I had roughly 4 to 6 hours, so I picked the parts that make a doc editor actually useful and tried to do them properly: writing, saving, sharing, and importing. I skipped anything that would have taken most of the time but only looked good in a demo, like live cursors.

## Stack, and why

| Layer | Choice | Why |
| --- | --- | --- |
| Editor | **TipTap 3** (built on ProseMirror) | Solid, well-known rich-text engine. Bold, lists, headings, undo and keyboard shortcuts work out of the box, so my time went into the product instead of fighting `contentEditable`. |
| Frontend | **React 19 + Vite + TypeScript** | Fast to build with, and TipTap has good React support. |
| Backend | **Express 5 + TypeScript** | Small and easy to read. Express 5 catches errors from async handlers, so there's one error handler instead of try/catch in every route. |
| Storage | **Postgres**: Neon in production, PGlite locally | Sharing is naturally relational (users, docs, who has access), so I wanted real SQL with foreign keys. Neon is free and plugs straight into Vercel. Locally, PGlite runs the same Postgres inside Node, so `npm install && npm run dev` still needs no database setup, and the tests run against real Postgres instead of a mock. |
| Validation | **Zod** | Each request is checked against a schema, and the error message goes straight to the user. |
| Deploy | **Vercel (free)** | The React app is served as static files and the Express API runs as one serverless function on the same domain. That means one URL, no CORS, automatic deploys from GitHub, and nothing for reviewers to pay for. |

## How the data is stored

```
users            id, email, name, password_hash
sessions         token -> user_id
documents        id, owner_id, title, content (HTML), version, timestamps
document_shares  (document_id, user_id) -> role: 'viewer' | 'editor'
```

- **Content is stored as HTML.** It's what TipTap produces and loads, it's what the `.docx` and `.md` converters output, and it's easy to export later. The risk with HTML is that someone could slip a `<script>` into a shared doc. So every save and import passes through a **server-side allowlist** (`server/src/sanitize.ts`) that keeps only the tags the editor can make, and throws away scripts, styles and event handlers. There's a test for this.
- **Each document has a `version` number.** Every save sends the version it started from. If it doesn't match what's in the database, the server returns `409` and the UI says "someone saved a newer version, reload". This is the simplest thing that stops two people from silently overwriting each other, without building real-time sync.

## Who can do what

All of it lives in one function, `documentService().require()` in `server/src/documents.ts`, so there's one place to look.

| Action | Owner | Editor | Viewer | No access |
| --- | --- | --- | --- | --- |
| Open and read | yes | yes | yes | 404 |
| Edit and rename | yes | yes | 403 | 404 |
| Share, change access, remove people | yes | 403 | 403 | 404 |
| Delete | yes | 403 | 403 | 404 |

People without access get **404, not 403**, so they can't tell whether a document exists by guessing IDs. The frontend hides buttons you can't use, but the server is what actually enforces the rules.

Sign-in is deliberately simple: three demo accounts, passwords hashed with scrypt, and a random session token in an httpOnly cookie. Real sign-up, password reset or SSO would be straightforward to add, but they don't help anyone judge the editor, so I left them out.

## Saving

`client/src/useAutosave.ts` waits about 800 ms after you stop typing, then sends only what changed (title, content, or both). It only ever has one save in flight. If you keep typing while a save is running, those changes are merged and sent right after. Ctrl/Cmd+S saves immediately. The browser warns you if you try to close the tab with unsaved changes. A failed save shows a **Retry** button and keeps your changes, so nothing is lost.

## File import

`.txt`, `.md` and `.docx`, up to 4 MB (Vercel's limit for a request is 4.5 MB), each one becomes a **new document** owned by the uploader:

- `.txt`: blank lines become paragraph breaks, single line breaks are kept
- `.md`: converted with `marked`
- `.docx`: converted with `mammoth`, which keeps headings, bold, italics and lists

All three go through the same sanitizer as normal saves. I chose "file becomes a new doc" over attachments because it's the most common real need ("I have notes in Word, I want them in here"), and it reuses the editor instead of adding file storage.

## Deployment

Vercel runs the backend as short-lived serverless functions, and each copy has its own throwaway disk. A local database file would vanish between requests, which is why production uses Neon, a hosted Postgres. The app picks its database at startup: if `DATABASE_URL` is set it connects with `pg`, otherwise it starts PGlite. The rest of the code doesn't know or care which one it's talking to.

The API is bundled into one file with esbuild (`scripts/build-vercel.mjs`) instead of letting Vercel compile it. I needed that because `sanitize-html` is an older CommonJS package that loads the ESM-only `htmlparser2`, and Vercel's function loader refuses to do that. Downgrading would have fixed it too, but the older version has known denial-of-service bugs with deeply nested HTML. The sanitizer runs on every user upload, so I wasn't willing to make that trade.

Schema setup runs when a function starts, inside a Postgres advisory lock. If several copies start at the same moment, they wait their turn instead of racing each other.

## What I chose not to build

- **Real-time co-editing and live cursors.** Doing this properly needs CRDTs (like Yjs) and WebSockets, and that could easily eat the whole timebox. The version check covers the dangerous case, which is losing someone's work.
- **Comments and suggestion mode.** Useful, but they matter less than the core flow working well.
- **Sign-up and password reset.** Demo accounts are enough to show sharing.

## Stretch features

Once the core was solid and deployed, I added three small things that fit with what was already there:

- **Role-based sharing (viewer vs editor).** A small change to the data model, but it makes the access rules much more realistic and gives the tests more to check.
- **Export to Markdown and PDF.** This is the other half of import. Markdown is converted in the browser with `turndown`, plus two small rules: one keeps lists tight instead of putting blank lines between bullets, and one keeps underline as `<u>`, since Markdown has no underline. PDF uses the browser's own print dialog with print styles that hide everything except the page. I chose that over generating PDFs on the server because the browser's output looks better and adds no dependency.
- **Version history.** Autosave fires about every second, so snapshotting every save would bury the history in noise. Instead, a save keeps the *previous* state only if there's no snapshot from the last 5 minutes, similar to how Google Docs groups changes. Restoring always saves the current state first, so a restore can be undone. The version check, snapshot and update all run in one transaction with the row locked, so two saves can't interleave. Viewers can browse history, but only owners and editors can restore.

## What I'd build next with 2 to 4 more hours

1. **"Who else is here" indicators**: a simple heartbeat showing who has the doc open. Much cheaper than full co-editing, and it makes conflicts less likely.
2. **Diffs in version history**, highlighting what changed instead of showing the whole earlier version.
3. **Session expiry and rate limiting on sign-in.** Sessions currently last until you sign out.
4. **Browser test in CI**: run `e2e/smoke.mjs` on every push.

## How I checked it works

- **15 API tests** (`npm test`) for sign-in, editing, cleaning HTML, conflicts, the full owner/editor/viewer/no-access matrix, import, version history (snapshots, throttling, restore, permissions) and the demo reset. They run against a real Postgres (PGlite), not a mock.
- **A browser test** (`npm run test:e2e`) that clicks through everything in real Chrome as three users. That includes a real `.docx` import, downloading and checking the Markdown export, restoring an old version, and two people editing the same doc at once. I ran it against both the local build and the live Vercel site.
- **TypeScript strict mode** on the server and the client.
