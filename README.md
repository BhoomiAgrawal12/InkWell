# Ajaia Docs

A small, focused document editor for teams. You can write a doc, format it, import a file, and share it with a teammate as an editor or a viewer. Everything saves on its own as you type.

**Live app:** _add the Render URL here after deploying_ (see [Deploying](#deploying))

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

## What it does

- **Create, rename, edit and reopen documents.** The title is editable at the top of the page. Content autosaves about a second after you stop typing, and the header tells you if it's saved, saving, or failed.
- **Rich text:** bold, italic, underline, strikethrough, headings (H1 to H3), bulleted and numbered lists, quotes, undo and redo. The usual keyboard shortcuts work, and Ctrl/Cmd+S saves right away.
- **File import:** upload a **.txt, .md or .docx** file (up to 5 MB) and it becomes a new document. Headings, bold, lists and so on carry over. Other file types get a clear "not supported" message. These limits are also shown in the app, next to the Import button.
- **Sharing:** the owner can share by email as **Can edit** or **Can view**, change someone's access, or remove it. The dashboard splits docs into **My documents** and **Shared with me**, with badges showing your access.
- **Safe saving:** if two people edit the same doc and one saves first, the other gets a "someone saved a newer version" message instead of quietly overwriting their work.

## Running it locally

You need **Node.js 20 or newer** (built and tested on Node 22).

```bash
npm install
npm run dev
```

Then open http://localhost:5173. This starts the API on port 3001 and the Vite dev server on 5173. The database is created at `data/ajaia.db` and filled with the demo accounts the first time it runs.

To run it the way it runs in production (one server, built frontend):

```bash
npm run build
npm start          # http://localhost:3001
```

To start over with a fresh database, stop the server and delete the `data/` folder.

### Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3001` | Port for the server |
| `DATABASE_FILE` | `data/ajaia.db` | Where the SQLite file lives |

## Tests

```bash
npm test           # API tests (Vitest + Supertest), about 2 seconds
npm run typecheck  # TypeScript check across server and client
```

The API tests cover the parts I'd least want to break: sign-in, the full sharing flow (owner, editor, viewer and someone with no access), stale-save conflicts, HTML cleaning, input checks and file import.

There's also a browser test that clicks through the whole product in Chrome and saves the screenshots in `docs/screenshots`:

```bash
rm -rf data && npm run build && npm start   # in one terminal
npm run test:e2e                            # in another
```

It uses your installed Chrome. Set `CHROME_PATH` if Chrome is somewhere other than `/usr/bin/google-chrome`.

## Deploying

The app is a single Node service, so it fits on Render's free plan.

1. Push this repo to GitHub.
2. In Render, go to **New → Blueprint** and pick the repo. It reads `render.yaml` and builds the `Dockerfile`.
3. Once it's live, paste the URL at the top of this README and in `SUBMISSION.md`.

Two things to know about the free plan:

- The service goes to sleep after about 15 minutes with no visitors. The first visit after that takes 30 to 60 seconds to wake it up.
- The disk isn't permanent. Docs survive page refreshes and normal use, but a redeploy or restart wipes them, and the demo accounts are created again. For real use I'd attach a persistent disk or move to Postgres. Nothing in the code is tied to the local file except one connection line.

You can also run the same image anywhere Docker works:

```bash
docker build -t ajaia-docs .
docker run -p 3001:3001 -v ajaia-data:/app/data ajaia-docs
```

## Project layout

```
server/src/
  index.ts        starts the server
  app.ts          Express setup, routes, error handling
  db.ts           SQLite schema and demo data
  auth.ts         sign in, sign out, sessions
  documents.ts    document and sharing endpoints, access checks
  importer.ts     turns .txt / .md / .docx into document HTML
  sanitize.ts     list of allowed HTML tags
server/test/      API tests
client/src/
  pages/          login, documents list, editor
  components/     toolbar, share dialog, layout
  useAutosave.ts  autosave and conflict handling
e2e/              browser smoke test and sample files
docs/             screenshots
```

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) explains the choices and tradeoffs, and [AI_WORKFLOW.md](AI_WORKFLOW.md) explains how I used AI.
