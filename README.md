# Ajaia Docs

A small, focused document editor for teams. You can write a doc, format it, import a file, and share it with a teammate as an editor or a viewer. Everything saves on its own as you type.

**Live app:** https://ajaia-docs-pink-six.vercel.app

![Editor](docs/screenshots/02-editor-formatting.png)

## Try it in 2 minutes

Sign in with one of the demo accounts. The login page has one-click buttons for each, so you don't need to type anything.

| Account | Password | What's set up |
| --- | --- | --- |
| `alice@ajaia.dev` | `demo1234` | Owns the "Welcome to Ajaia Docs" doc |
| `bob@ajaia.dev` | `demo1234` | Has the welcome doc shared with him (can edit) |
| `carol@ajaia.dev` | `demo1234` | Starts with nothing, good for testing sharing |

A good path through the app:

1. Sign in as **Alice**. Click **+ New document**, type a title, and write a few lines. Try bold, italic, underline, a heading and a list.
2. Refresh the page. Your title and formatting are still there.
3. Click **Share**, add `carol@ajaia.dev` and pick **Can view**.
4. Sign out and sign in as **Carol**. The doc shows up under **Shared with me** with a "View only" badge. Open it: you can read it, but you can't change it.
5. Click **Import file** and upload a `.txt`, `.md` or `.docx` file. It turns into a new doc you can edit.
6. In any doc, click **History** to see and restore earlier versions, or **Export** to download it as Markdown or save it as a PDF.

## What it does

- **Create, rename, edit and reopen documents.** The title is editable at the top of the page. Content autosaves about a second after you stop typing, and the header tells you if it's saved, saving, or failed.
- **Rich text:** bold, italic, underline, strikethrough, headings (H1 to H3), bulleted and numbered lists, quotes, undo and redo. The usual keyboard shortcuts work, and Ctrl/Cmd+S saves right away.
- **File import:** upload a **.txt, .md or .docx** file (up to 4 MB) and it becomes a new document. Headings, bold, lists and so on carry over. Other file types get a clear "not supported" message. These limits are also shown in the app, next to the Import button.
- **Sharing:** the owner can share by email as **Can edit** or **Can view**, change someone's access, or remove it. The dashboard splits docs into **My documents** and **Shared with me**, with badges showing your access.
- **Export:** download any doc as **Markdown**, or save it as a **PDF** through the browser's print dialog (pick "Save as PDF"). Only the page is printed, without the app around it.
- **Version history:** snapshots are kept as people edit (at most one every 5 minutes, so autosave doesn't flood the list). Click **History** to preview any earlier version and restore it. Restoring keeps the current version in history, so you can undo it. Viewers can look but not restore.
- **Safe saving:** if two people edit the same doc and one saves first, the other gets a "someone saved a newer version" message instead of quietly overwriting their work.

## Running it locally

You need **Node.js 20 or newer** (built and tested on Node 22).

```bash
npm install
npm run dev
```

Then open http://localhost:5173. This starts the API on port 3001 and the Vite dev server on 5173.

You don't need to install a database. Locally the app runs **PGlite**, a real Postgres engine that runs inside Node and keeps its data in `data/pglite/`. The demo accounts are created the first time it starts. In production the same code talks to a hosted Postgres (Neon) instead.

To run it the way it runs in production (one server, built frontend):

```bash
npm run build
npm start          # http://localhost:3001
```

To get back to the clean demo data, run `npm run db:reset` (or stop the server and delete the `data/` folder).

### Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3001` | Port for the server |
| `DATABASE_URL` | _(not set)_ | A Postgres connection string. If it's not set, the app uses the built-in local database. |
| `PGLITE_DIR` | `data/pglite` | Where the local database keeps its files |

## Tests

```bash
npm test           # API tests (Vitest + Supertest), about 2 seconds
npm run typecheck  # TypeScript check across server and client
```

The 15 API tests run against a real (in-memory) Postgres. They cover the parts I'd least want to break: sign-in, the full sharing flow (owner, editor, viewer and someone with no access), stale-save conflicts, HTML cleaning, input checks, file import, version history and the demo reset.

There's also a browser test that clicks through the whole product in Chrome and saves the screenshots in `docs/screenshots`:

```bash
rm -rf data && npm run build && npm start   # in one terminal
npm run test:e2e                            # in another
```

To run it against the live site instead: `BASE_URL=https://ajaia-docs-pink-six.vercel.app npm run test:e2e`.

It uses your installed Chrome. Set `CHROME_PATH` if Chrome is somewhere other than `/usr/bin/google-chrome`.

## Deploying

The live app runs on **Vercel**, with a free **Neon** Postgres database. Neither costs anything.

- `vercel.json` tells Vercel to run `npm run build` and then `scripts/build-vercel.mjs`. That script bundles the Express API into a single serverless function with esbuild, and puts it next to the built React app using Vercel's [Build Output API](https://vercel.com/docs/build-output-api/v3).
- Neon is connected through the Vercel Marketplace, which sets `DATABASE_URL` for the project automatically.
- The function and the database are both in `iad1` (US East), so each query is a short hop.
- Every push to `main` on GitHub deploys automatically.

To set it up from scratch on your own Vercel account:

```bash
npx vercel link                                                   # create or link the project
npx vercel integration add neon --billing-plan free_v3 --meta region=iad1
git push                                                          # or: npx vercel --prod
```

To wipe the live data back to the demo state (for example, before handing it to reviewers):

```bash
npx vercel env pull .env.production.local --environment=production
set -a; . ./.env.production.local; set +a; npm run db:reset
rm .env.production.local
```

There's also a `Dockerfile` if you'd rather run it as one container somewhere else:

```bash
docker build -t ajaia-docs .
docker run -p 3001:3001 -v ajaia-data:/app/data ajaia-docs
```

## Project layout

```
server/src/
  index.ts        starts the server
  app.ts          Express setup, routes, error handling
  db.ts           Postgres schema, demo data, Neon / PGlite connection
  auth.ts         sign in, sign out, sessions
  documents.ts    document and sharing endpoints, access checks
  importer.ts     turns .txt / .md / .docx into document HTML
  vercel.ts       serverless entry point used on Vercel
  sanitize.ts     list of allowed HTML tags
server/test/      API tests
client/src/
  pages/          login, documents list, editor
  components/     toolbar, share dialog, history panel, export menu, layout
  exporters.ts    HTML to Markdown, file download, print to PDF
  useAutosave.ts  autosave and conflict handling
scripts/          Vercel packaging and the demo reset
e2e/              browser smoke test and sample files
docs/             screenshots
```

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) explains the choices and tradeoffs, and [AI_WORKFLOW.md](AI_WORKFLOW.md) explains how I used AI.
