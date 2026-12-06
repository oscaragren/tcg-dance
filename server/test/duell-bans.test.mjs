import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

let t, clock, admin, a, b, c;
beforeEach(async () => {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ lineups: true, clock, random: seededRandom([0.99]) });
  admin = await t.adminCookie();
  [a, b, c] = [await t.registerPlayer(), await t.registerPlayer(), await t.registerPlayer()];
  for (const p of [a, b, c]) t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
});
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const balance = async (p) => { const s = (await api(p, "GET", "/api/game/state")).body; return [s.diamonds, s.reservedDiamonds]; };
const ban = (p) => t.request("POST", `/api/admin/users/${p.userId}/ban`, { cookie: admin, body: { days: 3 } });
const challenge = async (from, to, insats = 10) =>
  (await api(from, "POST", "/api/duell/challenges", { opponentUserId: to.userId, insats })).body.duellId;
const publish = async (from, insats = 20) => (await api(from, "POST", "/api/duell/open", { insats })).body;

test("a ban cancels the player's Öppna utmaningar and sent and received Utmaningar and refunds every Insats", async () => {
  await publish(b, 20);
  await challenge(b, c, 30);
  const received = await challenge(a, b, 40);
  const others = await challenge(a, c, 50); // unrelated to the banned player
  assert.deepEqual(await balance(b), [950, 50]);
  assert.equal((await ban(b)).status, 200);
  assert.deepEqual(await balance(b), [1000, 0]);
  assert.deepEqual(await balance(a), [950, 50]); // only the Utmaning to c is still held
  assert.deepEqual(await balance(c), [1000, 0]);
  assert.equal((await api(c, "GET", "/api/duell/open")).body.open.length, 0);
  const view = (await api(a, "GET", `/api/duell/${received}`)).body;
  assert.equal(view.status, "cancelled");
  assert.equal((await api(c, "POST", `/api/duell/challenges/${others}/decline`)).status, 200);
});

test("a Duell in progress is left alone and the banned player loses it at the 24-hour deadline", async () => {
  const id = await challenge(a, b, 100);
  await api(b, "POST", `/api/duell/challenges/${id}/accept`);
  await ban(b);
  assert.deepEqual(await balance(a), [900, 100]);
  assert.deepEqual(await balance(b), [900, 100]);
  assert.equal((await api(a, "POST", `/api/duell/${id}/play`, { spelkort: 1 })).status, 200);
  clock.advance(24 * 60 * 60 * 1000 + 1000);
  t.sweep();
  assert.deepEqual(await balance(a), [1100, 0]);
  assert.deepEqual(await balance(b), [900, 0]);
});

test("a banned player can't create, take, accept, decline or cancel challenges, play Spelkort or change Favoriter", async () => {
  const open = await publish(a, 20);
  const toB = await challenge(a, b, 10);
  const mine = await challenge(b, c, 10);
  const active = await challenge(c, b, 10);
  await api(b, "POST", `/api/duell/challenges/${active}/accept`);
  await ban(b);
  // ban cancelled toB and mine; set up fresh ones addressed to b while banned is impossible (no create), so check the rest
  const refused = [
    await api(b, "POST", "/api/duell/challenges", { opponentUserId: c.userId, insats: 10 }),
    await api(b, "POST", "/api/duell/open", { insats: 10 }),
    await api(b, "POST", `/api/duell/open/${open.duellId ?? open.id}/take`),
    await api(b, "POST", `/api/duell/challenges/${toB}/accept`),
    await api(b, "POST", `/api/duell/challenges/${toB}/decline`),
    await api(b, "POST", `/api/duell/challenges/${mine}/cancel`),
    await api(b, "POST", `/api/duell/${active}/play`, { spelkort: 1 }),
    await api(b, "PUT", `/api/favoriter/${c.userId}`),
    await api(b, "DELETE", `/api/favoriter/${c.userId}`),
  ];
  for (const r of refused) { assert.equal(r.status, 403); assert.equal(r.body.code, "BANNED"); }
  assert.deepEqual((await api(b, "GET", "/api/duell")).status, 200);
});
