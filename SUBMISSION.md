# Submission: Ajaia Docs

**Candidate:** Bhoomi Agrawal (bhoomiagrawal1212@gmail.com)

## Links

- **Live app:** https://ajaia-docs-pink-six.vercel.app
- **Code:** https://github.com/BhoomiAgrawal12/InkWell
- **Walkthrough video:** _add video URL_ (also in `VIDEO_URL.txt`)
- **Google Drive folder:** https://drive.google.com/drive/folders/1IJJOFIoS2EMZC8ADVzrlmJeZZ88HXrMA

## How to test it

Open the live app and click one of the demo accounts on the login screen. All of them use the password `demo1234`.

| Account | What's set up |
| --- | --- |
| `alice@ajaia.dev` | Owns the "Welcome to Ajaia Docs" document |
| `bob@ajaia.dev` | Has that document shared with him as an editor |
| `carol@ajaia.dev` | Starts with nothing, so you can share something with her |

The quickest way to see sharing: sign in as Alice, make a doc, share it with Carol as **Can view**, then sign in as Carol. The doc is under **Shared with me** and she can read it but not edit it.

It's hosted on Vercel with a Neon Postgres database, so everything you create stays there. If you want a clean slate, there's an `npm run db:reset` command (see the README).

## What's in this folder

| File / folder | What it is |
| --- | --- |
| `ajaia-docs-source.zip` | All the source code below in one download. It's the same as the GitHub repo. |
| `README.md` | Setup, how to run locally, tests and deploy steps |
| `ARCHITECTURE.md` | What I prioritised, how it's built, and what I left out |
| `AI_WORKFLOW.md` | How I used AI, what I changed, and how I checked it |
| `SUBMISSION.md` | This file |
| `VIDEO_URL.txt` | Link to the walkthrough video |
| `docs/screenshots/` | Screenshots of the main screens |
| `server/` | Express + Postgres backend, with API tests in `server/test/` |
| `client/` | React + TipTap frontend |
| `e2e/` | Browser test that clicks through the whole app, plus sample import files |
| `vercel.json`, `scripts/` | How the app is deployed to Vercel, plus the demo reset script |
| `Dockerfile` | Optional: run the whole app as one container |

## Features

- Creating, renaming, editing and reopening documents, with autosave and a visible save status
- Bold, italic, underline, strikethrough, headings, bulleted and numbered lists, quotes, undo and redo
- Importing `.txt`, `.md` and `.docx` files as new documents (up to 4 MB). Other types get a clear error.
- Sharing by email as **editor** or **viewer**, changing access and removing it, all enforced on the server
- Separate **My documents** and **Shared with me** lists, with badges showing your access
- A message when someone else saved first, instead of losing their work
- Data stored in Postgres (Neon), so it survives refreshes and redeploys, with formatting kept as cleaned HTML
- **Stretch:** export any doc to **Markdown** (download) or **PDF** (through the browser's print dialog)
- **Stretch:** **version history**. Snapshots are kept as people edit. You can preview any earlier version and restore it, and the restore itself can be undone.
- **Stretch:** role-based sharing (viewer vs editor), mentioned above
- 15 API tests, a full browser test, and TypeScript strict mode

## What's not there on purpose

- **Live co-editing and cursors.** Too big for the timebox. Instead, a version check stops overwrites.
- **Sign-up and password reset.** Demo accounts are enough to show sharing.
- **Comments and suggestion mode.** Useful, but bigger than the time I had left.

## What I'd do with another 2 to 4 hours

1. Show who else has a document open
2. A side-by-side diff in version history (right now it shows the whole earlier version)
3. Session expiry and rate limiting on sign-in
4. Run the browser test in CI on every push
