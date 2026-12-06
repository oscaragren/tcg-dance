import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

let t, clock, admin, a, b;
beforeEach(async () => {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ lineups: true, clock, random: seededRandom([0.99]) });
  admin = await t.adminCookie();
  [a, b] = [await t.registerPlayer(), await t.registerPlayer()];
  for (const p of [a, b]) t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
});
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const adm = (method, path, body) => t.request(method, path, { cookie: admin, body });
const state = async (p) => { const s = (await api(p, "GET", "/api/game/state")).body; return [s.diamonds, s.reservedDiamonds]; };
const challenge = async (from, to, insats = 100) => (await api(from, "POST", "/api/duell/challenges", { opponentUserId: to.userId, insats })).body.duellId;
const startDuell = async (insats = 100) => {
  const id = await challenge(a, b, insats);
  await api(b, "POST", `/api/duell/challenges/${id}/accept`);
  return id;
};
const flow = async () => (await adm("GET", "/api/admin/diamond-flow?days=7")).body;
const today = (f) => f.days.find((d) => d.date === "2026-03-10");

test("admin Duell routes require admin", async () => {
  assert.equal((await t.request("GET", "/api/admin/duells")).status, 401);
  assert.equal((await t.request("POST", "/api/admin/duells/x/cancel")).status, 401);
  assert.equal((await t.request("POST", "/api/admin/challenges/x/cancel")).status, 401);
});

test("the list shows Duells in progress, finished Duells and open challenges", async () => {
  const live = await startDuell(100);
  const open = (await api(a, "POST", "/api/duell/open", { insats: 30 })).body.duellId;
  const directed = await challenge(b, a, 40);
  const done = await challenge(a, b, 50);
  await api(b, "POST", `/api/duell/challenges/${done}/accept`);
  await api(a, "POST", `/api/duell/${done}/play`, { spelkort: 3 });
  clock.advance(25 * 60 * 60 * 1000); // b misses the deadline and forfeits `done` and `live`
  t.sweep();
  const fresh = await challenge(b, a, 60); // a challenge made after the sweep stays open
  const list = (await adm("GET", "/api/admin/duells")).body;
  const byId = (rows, id) => rows.find((r) => r.id === id);
  const finished = byId(list.duells, done);
  assert.equal(finished.status, "finished");
  assert.equal(finished.insats, 50);
  assert.equal(finished.challenger.username, a.username);
  assert.equal(finished.opponent.username, b.username);
  assert.equal(finished.winner.username, a.username);
  assert.equal(byId(list.duells, live).status, "finished");
  assert.deepEqual(list.challenges.map((c) => c.id).sort(), [open, directed, fresh].sort());
  assert.equal(byId(list.challenges, directed).kind, "directed");
  assert.equal(byId(list.challenges, directed).target.username, a.username);
});

test("the list shows a running Duell as in progress and an Öppen utmaning as open", async () => {
  const live = await startDuell(100);
  const open = (await api(a, "POST", "/api/duell/open", { insats: 30 })).body.duellId;
  const list = (await adm("GET", "/api/admin/duells")).body;
  assert.equal(list.duells.find((r) => r.id === live).status, "active");
  const c = list.challenges.find((r) => r.id === open);
  assert.equal(c.kind, "open");
  assert.equal(c.target, null);
  assert.equal(c.insats, 30);
});

test("cancel and refund both ends a Duell in progress and returns both Insatser", async () => {
  const id = await startDuell(100);
  assert.deepEqual(await state(a), [900, 100]);
  assert.deepEqual(await state(b), [900, 100]);
  assert.equal((await adm("POST", `/api/admin/duells/${id}/cancel`)).status, 200);
  assert.deepEqual(await state(a), [1000, 0]);
  assert.deepEqual(await state(b), [1000, 0]);
  const listed = (await adm("GET", "/api/admin/duells")).body.duells.find((r) => r.id === id);
  assert.equal(listed.status, "cancelled_by_admin");
  assert.equal((await api(a, "GET", `/api/duell/${id}`)).body.status, "cancelled_by_admin");
  // It no longer counts towards the record, can't be played and can't be cancelled twice.
  assert.deepEqual((await api(b, "GET", `/api/users/${a.userId}/profile`)).body.record, { won: 0, drawn: 0, lost: 0 });
  assert.equal((await api(a, "POST", `/api/duell/${id}/play`, { spelkort: 1 })).status, 409);
  assert.equal((await adm("POST", `/api/admin/duells/${id}/cancel`)).status, 409);
});

test("cancel and refund both refuses a Duell that is not in progress", async () => {
  assert.equal((await adm("POST", "/api/admin/duells/nope/cancel")).status, 404);
  const pending = await challenge(a, b, 100);
  assert.equal((await adm("POST", `/api/admin/duells/${pending}/cancel`)).status, 409);
});

test("cancelling an open challenge refunds its Insats", async () => {
  const open = (await api(a, "POST", "/api/duell/open", { insats: 30 })).body.duellId;
  const directed = await challenge(a, b, 40);
  assert.deepEqual(await state(a), [930, 70]);
  assert.equal((await adm("POST", `/api/admin/challenges/${open}/cancel`)).status, 200);
  assert.equal((await adm("POST", `/api/admin/challenges/${directed}/cancel`)).status, 200);
  assert.deepEqual(await state(a), [1000, 0]);
  assert.equal((await api(b, "GET", "/api/duell/open")).body.open.length, 0);
  assert.equal((await adm("GET", "/api/admin/duells")).body.challenges.length, 0);
  assert.equal((await adm("POST", `/api/admin/challenges/${open}/cancel`)).status, 409);
  const live = await startDuell(100);
  assert.equal((await adm("POST", `/api/admin/challenges/${live}/cancel`)).status, 409);
});

test("the Diamond flow shows Duell holds and payouts on their own lines, not as earned or spent", async () => {
  const id = await startDuell(100);
  let d = today(await flow());
  assert.equal(d.duellHeld, 200);
  assert.equal(d.held, 0); // Trade holds have their own line
  await api(a, "POST", `/api/duell/${id}/play`, { spelkort: 3 });
  clock.advance(25 * 60 * 60 * 1000); // b forfeits: a wins b's Insats
  t.sweep();
  const f = await flow(); // the payout lands on the next day, so check the totals
  const totals = f.totals;
  assert.equal(totals.duellHeld, 200);
  assert.equal(totals.duellReleased, 100); // the winner's own Insats
  assert.equal(totals.duellPayouts, 100);  // the loser's Insats moving to the winner
  assert.equal(totals.tradeDiamonds, 0);
  assert.equal(totals.held, 0);
  assert.equal(totals.earned, 0);
  assert.equal(totals.spent, 0);
});

test("a cancelled Duell shows as held then released in the Diamond flow", async () => {
  const id = await startDuell(100);
  await adm("POST", `/api/admin/duells/${id}/cancel`);
  const d = today(await flow());
  assert.equal(d.duellHeld, 200);
  assert.equal(d.duellReleased, 200);
  assert.equal(d.duellPayouts, 0);
});

test("a player's admin detail shows their Duell record and reserved Diamonds", async () => {
  const id = await startDuell(100);
  await api(a, "POST", `/api/duell/${id}/play`, { spelkort: 3 });
  await api(a, "POST", "/api/duell/open", { insats: 30 });
  let detail = (await adm("GET", `/api/admin/users/${a.userId}`)).body;
  assert.deepEqual(detail.duell, { record: { won: 0, drawn: 0, lost: 0 }, reservedDiamonds: 130 });
  clock.advance(25 * 60 * 60 * 1000);
  t.sweep();
  detail = (await adm("GET", `/api/admin/users/${a.userId}`)).body;
  assert.deepEqual(detail.duell, { record: { won: 1, drawn: 0, lost: 0 }, reservedDiamonds: 30 });
  const loser = (await adm("GET", `/api/admin/users/${b.userId}`)).body;
  assert.deepEqual(loser.duell, { record: { won: 0, drawn: 0, lost: 1 }, reservedDiamonds: 0 });
});
