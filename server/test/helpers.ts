import request from "supertest";
import { openDatabase, DEMO_PASSWORD } from "../src/db.js";
import { createApp } from "../src/app.js";

/** Snapshots on every save by default, so history tests don't need to wait 5 minutes. */
export async function setup(opts: { snapshotIntervalSeconds?: number } = {}) {
  const db = await openDatabase({ dataDir: "memory" });
  const app = createApp(db, { snapshotIntervalSeconds: opts.snapshotIntervalSeconds ?? 0 });

  async function loginAs(email: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/login").send({ email, password: DEMO_PASSWORD });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
    return agent;
  }

  return { db, app, loginAs };
}

export type TestContext = Awaited<ReturnType<typeof setup>>;
