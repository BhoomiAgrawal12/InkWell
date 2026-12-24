import { resolve } from "node:path";
import { openDatabase } from "./db.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const dbFile = process.env.DATABASE_FILE ?? resolve("data/ajaia.db");

const db = openDatabase(dbFile);
const app = createApp(db, { staticDir: resolve("dist") });

app.listen(port, () => {
  console.log(`Ajaia Docs API listening on http://localhost:${port} (db: ${dbFile})`);
});
