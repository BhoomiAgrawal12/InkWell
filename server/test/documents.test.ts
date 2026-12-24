import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { setup, type TestContext } from "./helpers.js";

let ctx: TestContext;
beforeEach(async () => {
  ctx = await setup();
});
afterEach(async () => {
  await ctx.db.close();
});

describe("auth", () => {
  it("blocks document access without a session", async () => {
    const res = await request(ctx.app).get("/api/documents");
    expect(res.status).toBe(401);
  });

  it("rejects a wrong password", async () => {
    const res = await request(ctx.app).post("/api/auth/login").send({ email: "alice@ajaia.dev", password: "nope" });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/incorrect/i);
  });
});

describe("documents", () => {
  it("creates, renames, edits and reopens a document with formatting intact", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const created = await alice.post("/api/documents").send({});
    expect(created.status).toBe(201);
    expect(created.body.title).toBe("Untitled document");

    const html = "<h2>Plan</h2><p><strong>Bold</strong> <em>it</em> <u>under</u></p><ol><li><p>one</p></li></ol>";
    const saved = await alice
      .patch(`/api/documents/${created.body.id}`)
      .send({ title: "Q1 plan", content: html, version: created.body.version });
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(2);

    const reopened = await alice.get(`/api/documents/${created.body.id}`);
    expect(reopened.body.title).toBe("Q1 plan");
    expect(reopened.body.content).toBe(html);
  });

  it("strips scripts and event handlers from saved content", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const res = await alice
      .post("/api/documents")
      .send({ content: '<p onclick="steal()">hi</p><script>alert(1)</script><img src=x onerror=alert(1)>' });
    expect(res.body.content).toBe("<p>hi</p>");
  });

  it("rejects a save based on a stale version instead of overwriting", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const { body: doc } = await alice.post("/api/documents").send({});
    await alice.patch(`/api/documents/${doc.id}`).send({ content: "<p>first</p>", version: 1 });
    const stale = await alice.patch(`/api/documents/${doc.id}`).send({ content: "<p>second</p>", version: 1 });
    expect(stale.status).toBe(409);
  });

  it("validates input", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const res = await alice.post("/api/documents").send({ title: "   " });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title/i);
  });
});

describe("sharing", () => {
  it("enforces owner / editor / viewer access end to end", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const bob = await ctx.loginAs("bob@ajaia.dev");
    const carol = await ctx.loginAs("carol@ajaia.dev");
    const { body: doc } = await alice.post("/api/documents").send({ title: "Roadmap" });

    // Not shared yet: Bob can't even tell it exists.
    expect((await bob.get(`/api/documents/${doc.id}`)).status).toBe(404);

    // Share as viewer: Bob can read but not write.
    expect((await alice.post(`/api/documents/${doc.id}/shares`).send({ email: "bob@ajaia.dev", role: "viewer" })).status).toBe(201);
    const bobList = await bob.get("/api/documents");
    expect(bobList.body.shared.map((d: { id: string }) => d.id)).toContain(doc.id);
    expect(bobList.body.owned.map((d: { id: string }) => d.id)).not.toContain(doc.id);
    expect((await bob.get(`/api/documents/${doc.id}`)).body.role).toBe("viewer");
    expect((await bob.patch(`/api/documents/${doc.id}`).send({ content: "<p>x</p>", version: 1 })).status).toBe(403);

    // Upgrade to editor: Bob can now save.
    await alice.post(`/api/documents/${doc.id}/shares`).send({ email: "bob@ajaia.dev", role: "editor" });
    expect((await bob.patch(`/api/documents/${doc.id}`).send({ content: "<p>x</p>", version: 1 })).status).toBe(200);

    // Editors can't reshare or delete; Carol still has no access.
    expect((await bob.post(`/api/documents/${doc.id}/shares`).send({ email: "carol@ajaia.dev" })).status).toBe(403);
    expect((await bob.delete(`/api/documents/${doc.id}`)).status).toBe(403);
    expect((await carol.get(`/api/documents/${doc.id}`)).status).toBe(404);

    // Revoke: Bob loses access.
    const bobId = (await bob.get("/api/auth/me")).body.user.id;
    await alice.delete(`/api/documents/${doc.id}/shares/${bobId}`);
    expect((await bob.get(`/api/documents/${doc.id}`)).status).toBe(404);
  });

  it("gives clear errors for unknown users and self-shares", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const { body: doc } = await alice.post("/api/documents").send({});
    const unknown = await alice.post(`/api/documents/${doc.id}/shares`).send({ email: "nobody@ajaia.dev" });
    expect(unknown.status).toBe(404);
    const self = await alice.post(`/api/documents/${doc.id}/shares`).send({ email: "alice@ajaia.dev" });
    expect(self.status).toBe(400);
  });
});

describe("file import", () => {
  it("turns an uploaded .txt file into a new owned document", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const res = await alice
      .post("/api/documents/import")
      .attach("file", Buffer.from("Meeting notes\n\nLine one\nLine <two>"), "standup.txt");
    expect(res.status).toBe(201);
    expect(res.body.title).toBe("standup");
    expect(res.body.role).toBe("owner");
    expect(res.body.content).toBe("<p>Meeting notes</p><p>Line one<br />Line &lt;two&gt;</p>");
  });

  it("refuses unsupported file types with a helpful message", async () => {
    const alice = await ctx.loginAs("alice@ajaia.dev");
    const res = await alice.post("/api/documents/import").attach("file", Buffer.from("%PDF"), "report.pdf");
    expect(res.status).toBe(415);
    expect(res.body.error).toMatch(/\.txt, \.md, \.docx/);
  });
});

describe("demo reset", () => {
  it("wipes user data and restores the seeded accounts and welcome doc", async () => {
    const { resetDemoData, WELCOME_DOC_ID } = await import("../src/db.js");
    const alice = await ctx.loginAs("alice@ajaia.dev");
    await alice.post("/api/documents").send({ title: "Scratch" });
    await resetDemoData(ctx.db);

    // Old sessions are gone, so sign in again.
    expect((await alice.get("/api/documents")).status).toBe(401);
    const fresh = await ctx.loginAs("alice@ajaia.dev");
    const { body } = await fresh.get("/api/documents");
    expect(body.owned.map((d: { id: string }) => d.id)).toEqual([WELCOME_DOC_ID]);
  });
});
