import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { fileURLToPath } from "node:url";
import { mountMembers } from "./members.js";

async function fixture(t) {
  const origin = "https://test.example";
  const app = express();
  const user = { user_id: "21111111-1111-4111-8111-111111111111", status: "approved", email: "member@example.invalid", is_admin: false };
  const track = { user, calls: [], confirmed: true, active: true };
  async function fetcher(url, options) {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : null;
    track.calls.push({ path, body, method: options.method });
    if (path === "/auth/v1/token") {
      return Response.json({
        access_token: "one.two.three", refresh_token: "never-send-this", expires_in: 3600,
        user: { id: user.user_id, email_confirmed_at: track.confirmed ? "2026-01-01" : null }
      });
    }
    if (path === "/auth/v1/logout") { track.active = false; return new Response(null, { status: 204 }); }
    if (path === "/rest/v1/rpc/gene_membership") {
      if (track.down) throw new Error("unavailable");
      return Response.json(track.active ? [user] : []);
    }
    if (path === "/rest/v1/gene_members") return Response.json([body]);
    if (path === "/auth/v1/signup" && track.mailError) return Response.json({ error_code: "email_address_not_authorized" }, {status: 400});
    return Response.json({});
  }
  mountMembers(app, { env: { APP_ORIGIN: origin }, directory: fileURLToPath(new URL("../public/", import.meta.url)), fetcher });
  app.use((_req, res) => res.json({ private: true }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  track.request = (path, body, cookie = "", from = origin) => fetch(base + path, {
    method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", origin: from, cookie },
    body: body && JSON.stringify(body)
  });
  track.login = () => track.request("/api/auth/login", { email: user.email, password: "test-password" });
  return track;
}

test("logged-out app serves only sign-in and blocks all business routes without a session", async t => {
  const { request } = await fixture(t);
  for (const path of ["/", "/index.html", "/other"]) {
    const html = await (await request(path)).text();
    assert.ok(html.includes("회원 로그인") && !html.includes("GENE_DATABASE"));
  }
  for (const url of ["auth/me", "health", "insurance/plans", "insurance/products", "members", "records"]) {
    const r = await request("/api/" + url);
    assert.equal(r.status, 401);
    assert.match(r.headers.get("cache-control"), /no-store/);
  }
  for (const path of ["analyze", "insurance/match", "records"]) assert.equal((await request("/api/" + path, {})).status, 401);
  assert.equal((await request("/api/auth/login", {}, "", "https://other.example")).status, 403);
});

test("signup does not pass roles or issue sessions and reports failed mail delivery", async t => {
  const s = await fixture(t);
  const body = { email: s.user.email, password: "test-password", is_admin: true };
  const r = await s.request("/api/auth/signup", body);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal(r.status, 200);
  assert.equal(s.calls[0].body.is_admin, undefined);
  assert.equal(s.calls[0].body.code_challenge_method, "s256");
  s.mailError = true;
  assert.equal((await s.request("/api/auth/signup", body)).status, 503);
  assert.equal((await s.request("/api/auth/resend", {email: s.user.email})).status, 200);
});

test("unverified, pending and suspended users do not receive a cookie", async t => {
  const s = await fixture(t);
  for (const status of ["pending", "suspended", "approved"]) {
    s.active = true;
    s.user.status = status;
    s.confirmed = status !== "approved";
    const r = await s.login();
    assert.equal(r.status, 403);
    assert.equal(r.headers.get("set-cookie"), null);
    assert.equal(s.active, false);
  }
});

test("approval is checked on every request and logout revokes the session", async t => {
  const s = await fixture(t);
  const r = await s.login();
  assert.deepEqual(await r.json(), { ok: true });
  const header = r.headers.get("set-cookie");
  for (const attr of ["HttpOnly","Secure","SameSite=Lax","__Host-gene="]) assert.ok(header.includes(attr));
  const cookie = header.split(";")[0];
  const me = () => s.request("/api/auth/me", null, cookie);
  assert.equal((await me()).status, 200);
  assert.equal((await s.request("/api/members", null, cookie)).status, 403);
  await s.request("/api/records", {consultant_id:"forged", client_alias:"sample"}, cookie);
  assert.equal(s.calls.at(-1).body.consultant_id, s.user.user_id);
  s.user.status = "suspended";
  assert.equal((await me()).status, 401);
  s.user.status = "approved";
  s.down = true;
  assert.equal((await me()).status, 503);
  s.down = false;
  assert.equal((await s.request("/api/auth/logout", {}, cookie)).status, 200);
  assert.equal((await me()).status, 401);
});

test("admin status changes never grant admin rights or allow self-edit", async t => {
  const s = await fixture(t);
  s.user.is_admin = true;
  const cookie = (await s.login()).headers.get("set-cookie").split(";")[0];
  const change = id => s.request("/api/members/" + id, {status:"approved", is_admin:true}, cookie);
  assert.equal((await change(s.user.user_id)).status, 400);
  assert.equal((await change("31111111-1111-4111-8111-111111111111")).status, 200);
  assert.deepEqual(s.calls.at(-1).body, { status:"approved" });
});
