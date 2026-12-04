import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, startTestApp } from "./harness.mjs";

let t, clock, admin, alice, bob;
beforeEach(async () => {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ clock });
  admin = await t.adminCookie();
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  fund(alice, 500); fund(bob, 500);
  t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, 'r1')").run(bob.userId);
});
afterEach(() => t.close());

const DAY = 24 * 60 * 60 * 1000;
const fund = (p, n) => t.db.prepare("UPDATE player_state SET diamonds = ? WHERE user_id = ?").run(n, p.userId);
const state = async (p) => (await t.request("GET", "/api/game/state", { cookie: p.cookie })).body;
const send = (from, to, body = {}) =>
  t.request("POST", "/api/trade", { cookie: from.cookie, body: { receiverUserId: to.userId, offeredCardIds: [], requestedCardIds: ["r1"], offeredDiamonds: 100, requestedDiamonds: 0, ...body } });
const act = (who, id, verb, body) => t.request("POST", `/api/trade/${id}/${verb}`, { cookie: who.cookie, body });
const breakdown = async (p) => t.request("GET", "/api/game/reserved-diamonds", { cookie: p.cookie });

test("sending a Trade holds the offered Diamonds and shows them as reserved", async () => {
  const res = await send(alice, bob);
  assert.equal(res.status, 201);
  const s = await state(alice);
  assert.equal(s.diamonds, 400);
  assert.equal(s.reservedDiamonds, 100);
  assert.equal((await state(bob)).reservedDiamonds, 0);
});

test("sending is refused when the balance cannot cover the offer, also across several Trades", async () => {
  assert.equal((await send(alice, bob, { offeredDiamonds: 501 })).status, 400);
  assert.equal((await send(alice, bob, { offeredDiamonds: 300 })).status, 201);
  assert.equal((await send(alice, bob, { offeredDiamonds: 300 })).status, 400);
  const s = await state(alice);
  assert.equal(s.diamonds, 200); assert.equal(s.reservedDiamonds, 300);
});

test("declining releases the held Diamonds", async () => {
  const { body } = await send(alice, bob);
  assert.equal((await act(bob, body.tradeId, "reject")).status, 204);
  const s = await state(alice);
  assert.equal(s.diamonds, 500); assert.equal(s.reservedDiamonds, 0);
});

test("cancelling releases the held Diamonds", async () => {
  const { body } = await send(alice, bob);
  assert.equal((await act(alice, body.tradeId, "cancel")).status, 204);
  const s = await state(alice);
  assert.equal(s.diamonds, 500); assert.equal(s.reservedDiamonds, 0);
});

test("a counter-offer releases the original hold and holds the counter-offerer's Diamonds", async () => {
  const { body } = await send(alice, bob);
  const counter = await act(bob, body.tradeId, "counter", { offeredCardIds: ["r1"], offeredDiamonds: 50, requestedCardIds: [], requestedDiamonds: 10 });
  assert.equal(counter.status, 201);
  const a = await state(alice), b = await state(bob);
  assert.deepEqual([a.diamonds, a.reservedDiamonds], [500, 0]);
  assert.deepEqual([b.diamonds, b.reservedDiamonds], [450, 50]);
});

test("a counter-offer is refused when the counter-offerer cannot cover it, and the original stays held", async () => {
  const { body } = await send(alice, bob);
  assert.equal((await act(bob, body.tradeId, "counter", { offeredDiamonds: 900, requestedDiamonds: 1 })).status, 400);
  assert.equal((await state(alice)).reservedDiamonds, 100);
});

test("accepting moves the held Diamonds to the receiver and clears the reservation", async () => {
  const { body } = await send(alice, bob);
  assert.equal((await act(bob, body.tradeId, "accept")).status, 200);
  const a = await state(alice), b = await state(bob);
  assert.deepEqual([a.diamonds, a.reservedDiamonds], [400, 0]);
  assert.deepEqual([b.diamonds, b.reservedDiamonds], [600, 0]);
});

test("accepting no longer fails because the sender spent the offered Diamonds elsewhere", async () => {
  const { body } = await send(alice, bob, { offeredDiamonds: 500 });
  // Everything is held, so the sender cannot buy a Pack with it.
  assert.equal((await t.request("POST", "/api/game/buy-pack", { cookie: alice.cookie, body: { collectionId: "test", quantity: 1 } })).status, 400);
  assert.equal((await act(bob, body.tradeId, "accept")).status, 200);
  assert.equal((await state(bob)).diamonds, 1000);
});

test("requested Diamonds are still checked and moved only on acceptance", async () => {
  const { body } = await send(alice, bob, { requestedDiamonds: 40 });
  assert.equal((await state(bob)).reservedDiamonds, 0);
  fund(bob, 10);
  assert.equal((await act(bob, body.tradeId, "accept")).status, 409);
  assert.equal((await state(alice)).reservedDiamonds, 100);
  fund(bob, 500);
  assert.equal((await act(bob, body.tradeId, "accept")).status, 200);
  assert.equal((await state(alice)).diamonds, 400 + 40);
  assert.equal((await state(bob)).diamonds, 500 - 40 + 100);
});

test("a ban cancels pending Trades and releases their held Diamonds", async () => {
  await send(alice, bob);
  const incoming = await send(bob, alice, { offeredDiamonds: 70, requestedCardIds: [], requestedDiamonds: 5 });
  assert.equal(incoming.status, 201);
  const res = await t.request("POST", `/api/admin/users/${bob.userId}/ban`, { cookie: admin, body: { days: 3 } });
  assert.equal(res.status, 200);
  assert.equal((await state(alice)).reservedDiamonds, 0);
  assert.equal((await state(alice)).diamonds, 500);
  assert.equal((await state(bob)).reservedDiamonds, 0);
  assert.equal((await state(bob)).diamonds, 500);
});

test("expiry after 7 days releases the held Diamonds when anyone uses the game", async () => {
  await send(alice, bob);
  clock.advance(7 * DAY + 1000);
  // Bob (not the sender) uses the game; Alice's Diamonds come back.
  await t.request("GET", "/api/trade", { cookie: bob.cookie });
  const a = await state(alice);
  assert.deepEqual([a.diamonds, a.reservedDiamonds], [500, 0]);
});

test("the background sweep releases expired Trades for players who never return", async () => {
  await send(alice, bob);
  clock.advance(7 * DAY + 1000);
  t.sweep();
  const row = t.db.prepare("SELECT diamonds FROM player_state WHERE user_id = ?").get(alice.userId);
  assert.equal(row.diamonds, 500);
  assert.equal(t.db.prepare("SELECT COUNT(*) n FROM reservations").get().n, 0);
});

test("an expired Trade cannot be accepted and holds nothing", async () => {
  const { body } = await send(alice, bob);
  clock.advance(7 * DAY + 1000);
  assert.equal((await act(bob, body.tradeId, "accept")).status, 400);
  assert.equal((await state(alice)).diamonds, 500);
});

test("the breakdown lists each reservation with its source Trade", async () => {
  const one = await send(alice, bob, { offeredDiamonds: 30 });
  const two = await send(alice, bob, { offeredDiamonds: 20 });
  const res = await breakdown(alice);
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 50);
  const byId = Object.fromEntries(res.body.reservations.map((r) => [r.sourceId, r]));
  assert.equal(byId[one.body.tradeId].amount, 30);
  assert.equal(byId[one.body.tradeId].sourceType, "trade");
  assert.equal(byId[two.body.tradeId].amount, 20);
  assert.equal((await breakdown(bob)).body.reservations.length, 0);
  assert.equal((await t.request("GET", "/api/game/reserved-diamonds")).status, 401);
});

test("the admin Diamond flow shows held and released Diamonds as their own line", async () => {
  const a = await send(alice, bob, { offeredDiamonds: 60 });
  await send(alice, bob, { offeredDiamonds: 40 });
  await act(alice, a.body.tradeId, "cancel");
  const f = (await t.request("GET", "/api/admin/diamond-flow?days=7", { cookie: admin })).body;
  const d = f.days.find((x) => x.date === "2026-03-10");
  assert.equal(d.held, 100);
  assert.equal(d.released, 60);
  assert.equal(d.earned, 0); assert.equal(d.spent, 0);
  assert.equal(f.totals.held, 100); assert.equal(f.totals.released, 60);
});

test("launch step holds pending Trades oldest first per sender and cancels uncoverable ones with an Announcement", async () => {
  const ins = t.db.prepare("INSERT INTO trades (id, sender_user_id, receiver_user_id, offered_card_ids, offered_diamonds, requested_card_ids, requested_diamonds, status, created_at) VALUES (?, ?, ?, '[]', ?, '[\"r1\"]', 0, 'pending', ?)");
  ins.run("old", alice.userId, bob.userId, 300, "2026-03-08T10:00:00.000Z");
  ins.run("new", alice.userId, bob.userId, 300, "2026-03-09T10:00:00.000Z");
  ins.run("small", alice.userId, bob.userId, 150, "2026-03-09T11:00:00.000Z");
  const announcements = () => t.db.prepare("SELECT COUNT(*) n FROM announcements").get().n;
  const before = announcements();
  const report = t.holdPendingTrades();
  assert.equal(report.cancelled, 1);
  const status = (id) => t.db.prepare("SELECT status FROM trades WHERE id = ?").get(id).status;
  assert.deepEqual(["old", "new", "small"].map(status), ["pending", "cancelled", "pending"]);
  const a = await state(alice);
  assert.deepEqual([a.diamonds, a.reservedDiamonds], [50, 450]);
  assert.equal(announcements(), before + 1);
  // Idempotent.
  assert.equal(t.holdPendingTrades().cancelled, 0);
  assert.equal((await state(alice)).reservedDiamonds, 450);
  assert.equal(announcements(), before + 1);
});

test("the breakdown names the Trade by its counterpart and never exposes a raw source type", async () => {
  await send(alice, bob, { offeredDiamonds: 30 });
  t.db.prepare("INSERT INTO reservations (user_id, source_type, source_id, amount, created_at) VALUES (?, 'mystery', 'x', 5, ?)").run(alice.userId, new Date(clock.now()).toISOString());
  const { reservations } = (await breakdown(alice)).body;
  assert.match(reservations[0].label, new RegExp(bob.username));
  assert.ok(reservations[1].label && !reservations[1].label.includes("mystery"));
});

test("held and released Diamonds do not make a player active in the flow or the stats", async () => {
  const a = await send(alice, bob, { offeredDiamonds: 60 });
  await act(alice, a.body.tradeId, "cancel");
  t.db.prepare("DELETE FROM trades").run();
  const f = (await t.request("GET", "/api/admin/diamond-flow?days=7", { cookie: admin })).body;
  assert.equal(f.days.find((x) => x.date === "2026-03-10").activePlayers, 0);
  const s = (await t.request("GET", "/api/admin/stats?days=7", { cookie: admin })).body;
  assert.equal(s.totals.active7d, 0);
});

test("the admin user history lists held and released Diamonds", async () => {
  const a = await send(alice, bob, { offeredDiamonds: 60 });
  await act(alice, a.body.tradeId, "cancel");
  const h = (await t.request("GET", `/api/admin/users/${alice.userId}`, { cookie: admin })).body.diamondHistory;
  assert.deepEqual(h.map((x) => x.type).sort(), ["diamonds_held", "diamonds_released"]);
});

test("launch step expires Trades already past 7 days instead of holding and cancelling them", async () => {
  const ins = t.db.prepare("INSERT INTO trades (id, sender_user_id, receiver_user_id, offered_card_ids, offered_diamonds, requested_card_ids, requested_diamonds, status, created_at) VALUES (?, ?, ?, '[]', ?, '[\"r1\"]', 0, 'pending', ?)");
  ins.run("stale", alice.userId, bob.userId, 900, new Date(clock.now() - 8 * DAY).toISOString());
  const before = t.db.prepare("SELECT COUNT(*) n FROM announcements").get().n;
  const report = t.holdPendingTrades();
  assert.equal(report.cancelled, 0);
  assert.equal(t.db.prepare("SELECT status FROM trades WHERE id = 'stale'").get().status, "expired");
  assert.equal(t.db.prepare("SELECT COUNT(*) n FROM announcements").get().n, before);
  assert.equal((await state(alice)).diamonds, 500);
});

test("launch step announces reserved Diamonds to players even when no Trade had to be cancelled, and only once", async () => {
  const ins = t.db.prepare("INSERT INTO trades (id, sender_user_id, receiver_user_id, offered_card_ids, offered_diamonds, requested_card_ids, requested_diamonds, status, created_at) VALUES (?, ?, ?, '[]', ?, '[\"r1\"]', 0, 'pending', ?)");
  ins.run("p1", alice.userId, bob.userId, 100, "2026-03-09T10:00:00.000Z");
  const list = async () => (await t.request("GET", "/api/announcements", { cookie: bob.cookie })).body;
  const countBefore = JSON.stringify(await list()).split("reserver").length;
  assert.equal(t.holdPendingTrades().cancelled, 0);
  const after = JSON.stringify(await list());
  assert.ok(after.split("reserver").length > countBefore);
  t.holdPendingTrades();
  assert.equal(JSON.stringify(await list()), after);
});
