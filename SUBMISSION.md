# Submission: Ajaia Docs

**Candidate:** Bhoomi Agrawal (bhoomiagrawal1212@gmail.com)

## Links

- **Live app:** _add Render URL_
- **Walkthrough video:** _add video URL_ (also in `VIDEO_URL.txt`)
- **Google Drive folder:** _add Drive folder link_

## How to test it

Open the live app and click one of the demo accounts on the login screen. All of them use the password `demo1234`.

| Account | What's set up |
| --- | --- |
| `alice@ajaia.dev` | Owns the "Welcome to Ajaia Docs" document |
| `bob@ajaia.dev` | Has that document shared with him as an editor |
| `carol@ajaia.dev` | Starts with nothing, so you can share something with her |

The quickest way to see sharing: sign in as Alice, make a doc, share it with Carol as **Can view**, then sign in as Carol. The doc is under **Shared with me** and she can read it but not edit it.

The free host sleeps when nobody's using it, so the first load can take up to a minute. A redeploy resets the data back to the demo accounts.

## What's in this folder

| File / folder | What it is |
| --- | --- |
| `README.md` | Setup, how to run locally, tests and deploy steps |
| `ARCHITECTURE.md` | What I prioritised, how it's built, and what I left out |
| `AI_WORKFLOW.md` | How I used AI, what I changed, and how I checked it |
| `SUBMISSION.md` | This file |
| `VIDEO_URL.txt` | Link to the walkthrough video |
| `docs/screenshots/` | Screenshots of the main screens |
| `server/` | Express + SQLite backend, with API tests in `server/test/` |
| `client/` | React + TipTap frontend |
| `e2e/` | Browser test that clicks through the whole app, plus sample import files |
| `Dockerfile`, `render.yaml` | How the app is deployed |

## What works

- Creating, renaming, editing and reopening documents, with autosave and a visible save status
- Bold, italic, underline, strikethrough, headings, bulleted and numbered lists, quotes, undo and redo
- Importing `.txt`, `.md` and `.docx` files as new documents (up to 5 MB). Other types get a clear error.
- Sharing by email as **editor** or **viewer**, changing access and removing it, all enforced on the server
- Separate **My documents** and **Shared with me** lists, with badges showing your access
- A message when someone else saved first, instead of losing their work
- Data stored in SQLite, so it survives refreshes, with formatting kept as cleaned HTML
- 10 API tests, a full browser test, and TypeScript strict mode

## What's not there (on purpose)

- **Live co-editing and cursors.** Too big for the timebox. Instead, a version check stops overwrites.
- **Sign-up and password reset.** Demo accounts are enough to show sharing.
- **Permanent storage on the free host.** Data resets on redeploy. Locally it's kept in `data/ajaia.db`.
- **Comments, version history, export.** Listed under next steps.

## What I'd do with another 2 to 4 hours

1. Export to Markdown and PDF
2. Version history with restore
3. Show who else has a document open
4. Postgres and a persistent disk for production
5. Run the browser test in CI on every push
