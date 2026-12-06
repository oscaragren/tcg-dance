import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, startTestApp } from "./harness.mjs";
import { setMaintenance } from "../maintenance.mjs";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let t, admin, alice, bob;
beforeEach(async () => {
  t = await startTestApp({ lineups: true, clock: fakeClock("2026-03-10T12:00:00+01:00") });
  admin = await t.adminCookie();
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  for (const p of [alice, bob]) t.db.prepare("UPDATE player_state SET diamonds = 500 WHERE user_id = ?").run(p.userId);
  t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, 'r1')").run(bob.userId);
});
afterEach(() => t.close());

const maintenance = (body) => t.request("PUT", "/api/admin/maintenance", { cookie: admin, body });
const challenge = (from, to) => t.request("POST", "/api/duell/challenges", { cookie: from.cookie, body: { opponentUserId: to.userId, insats: 50 } });
const publish = (from) => t.request("POST", "/api/duell/open", { cookie: from.cookie, body: { insats: 50 } });
const accept = (who, id) => t.request("POST", `/api/duell/challenges/${id}/accept`, { cookie: who.cookie });
const play = (p, id, spelkort) => t.request("POST", `/api/duell/${id}/play`, { cookie: p.cookie, body: { spelkort } });
const status = (id) => t.db.prepare("SELECT status FROM duells WHERE id = ?").get(id).status;
const sendTrade = () => t.request("POST", "/api/trade", { cookie: alice.cookie, body: { receiverUserId: bob.userId, offeredCardIds: [], requestedCardIds: ["r1"], offeredDiamonds: 100, requestedDiamonds: 0 } });
const tradeStatus = (id) => t.db.prepare("SELECT status FROM trades WHERE id = ?").get(id).status;

test("maintenance records when it was switched on", async () => {
  await maintenance({ on: true });
  const row = t.db.prepare("SELECT value FROM settings WHERE key = 'maintenance'").get();
  assert.equal(JSON.parse(row.value).since, new Date(t.clock.now()).toISOString());
});

test("nothing expires while maintenance is on, even on the sweep", async () => {
  const { body: u } = await challenge(alice, bob);
  const { body: o } = await publish(alice);
  const { body: tr } = await sendTrade();
  await maintenance({ on: true });
  t.clock.advance(30 * DAY);
  t.sweep();
  assert.equal(status(u.duellId), "pending");
  assert.equal(status(o.duellId), "pending");
  assert.equal(tradeStatus(tr.tradeId), "pending");
});

test("an Utmaning, an Öppen utmaning and a Trade get exactly the maintenance time extra", async () => {
  const { body: u } = await challenge(alice, bob);
  const { body: o } = await publish(alice);
  const { body: tr } = await sendTrade();
  t.clock.advance(40 * HOUR); // 8 h left on the challenges
  await maintenance({ on: true });
  t.clock.advance(3 * DAY);
  await maintenance({ on: false });

  t.clock.advance(8 * HOUR - 1000);
  t.sweep();
  assert.equal(status(u.duellId), "pending");
  assert.equal(status(o.duellId), "pending");
  t.clock.advance(1000);
  t.sweep();
  assert.equal(status(u.duellId), "expired");
  assert.equal(status(o.duellId), "expired");
  assert.equal(tradeStatus(tr.tradeId), "pending");
  t.clock.advance(5 * DAY - 1000); // 1 s before 7 days + 3 days after sending
  t.sweep();
  assert.equal(tradeStatus(tr.tradeId), "pending");
  t.clock.advance(2000);
  t.sweep();
  assert.equal(tradeStatus(tr.tradeId), "expired");
});

test("a Duell round deadline is pushed back by the maintenance time", async () => {
  const { body } = await challenge(alice, bob);
  await accept(bob, body.duellId);
  t.clock.advance(20 * HOUR); // 4 h left in round 1
  await maintenance({ on: true });
  t.clock.advance(2 * DAY);
  await maintenance({ on: false });
  t.clock.advance(4 * HOUR - 1000);
  t.sweep();
  assert.equal(status(body.duellId), "active");
  assert.equal((await play(alice, body.duellId, 3)).status, 200);
  t.clock.advance(1000);
  t.sweep();
  assert.equal(status(body.duellId), "finished"); // alice played, bob forfeits
});

test("an auto-reopen window extends deadlines too", async () => {
  const { body } = await challenge(alice, bob);
  t.clock.advance(40 * HOUR);
  const reopensAt = new Date(t.clock.now() + 2 * DAY).toISOString();
  const { setMaintenance } = await import("../maintenance.mjs");
  setMaintenance(t.db, { on: true, reopensAt, autoReopen: true, nowMs: t.clock.now() });
  t.clock.advance(2 * DAY);
  t.sweep(); // lifts and extends
  t.clock.advance(8 * HOUR - 1000);
  t.sweep();
  assert.equal(status(body.duellId), "pending");
  t.clock.advance(1000);
  t.sweep();
  assert.equal(status(body.duellId), "expired");
});

test("an auto-reopen noticed late extends deadlines by the real window, not by the time until it was noticed", async () => {
  const { body: u } = await challenge(alice, bob);
  const created = t.db.prepare("SELECT created_at FROM duells WHERE id = ?").get(u.duellId).created_at;
  const reopensAt = new Date(t.clock.now() + DAY).toISOString();
  setMaintenance(t.db, { on: true, autoReopen: true, reopensAt, nowMs: t.clock.now() }); // as the migration script does
  t.clock.advance(3 * DAY); // nobody noticed the reopening for two more days
  t.sweep();
  const after = t.db.prepare("SELECT created_at FROM duells WHERE id = ?").get(u.duellId).created_at;
  assert.equal(Date.parse(after) - Date.parse(created), DAY);
});
