import { resolve } from "node:path";
import { openDatabase } from "./db.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const url = process.env.DATABASE_URL;
const dataDir = process.env.PGLITE_DIR ?? resolve("data/pglite");

const db = await openDatabase({ url, dataDir });
const app = createApp(db, { staticDir: resolve("dist") });

app.listen(port, () => {
  console.log(`Ajaia Docs listening on http://localhost:${port} (db: ${url ? "Postgres via DATABASE_URL" : dataDir})`);
});
