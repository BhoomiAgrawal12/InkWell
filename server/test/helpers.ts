import request from "supertest";
import { openDatabase, DEMO_PASSWORD } from "../src/db.js";
import { createApp } from "../src/app.js";

export function setup() {
  const db = openDatabase(":memory:");
  const app = createApp(db);

  async function loginAs(email: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/login").send({ email, password: DEMO_PASSWORD });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
    return agent;
  }

  return { db, app, loginAs };
}
