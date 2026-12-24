// Resets the database to the demo state (3 users + the shared welcome doc).
//   Local:      npm run db:reset
//   Production: DATABASE_URL=... npm run db:reset   (e.g. after `vercel env pull`)
import { resolve } from "node:path";
import { openDatabase, resetDemoData } from "../server/src/db.js";

const url = process.env.DATABASE_URL;
const db = await openDatabase({ url, dataDir: process.env.PGLITE_DIR ?? resolve("data/pglite") });
await resetDemoData(db);
await db.close();
console.log(`Reset ${url ? "the Postgres database at DATABASE_URL" : "the local database"} to demo data.`);
