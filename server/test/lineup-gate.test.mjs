import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp, TEST_CATALOG } from "./harness.mjs";

const CATALOG = {
  ...TEST_CATALOG,
  cards: ["a1", "a2", "a3", "a4", "a5", "a6"].map((id) => ({ id, collectionId: "test", rarity: "common", name: id })),
  collections: [{ id: "test", label: "Test", pack: { label: "Test pack", cardCount: 1, price: 10 } }],
  copiesPerRarity: { common: 1, rare: 1, epic: 1, legendary: 1, special: 1 },
};

let t, alice, bob;
beforeEach(async () => {
  t = await startTestApp({ clock: fakeClock("2026-03-10T12:00:00+01:00"), random: seededRandom([0.99]), catalog: CATALOG });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  for (const p of [alice, bob]) t.db.prepare("UPDATE player_state SET diamonds = 500 WHERE user_id = ?").run(p.userId);
});
afterEach(() => t.close());

const give = (p, ids) => {
  for (const c of ids) t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, ?)").run(p.userId, c);
  t.lineupBoot();
};
const FIVE = ["a1", "a2", "a3", "a4", "a5"];
const open = (p) => t.request("POST", "/api/duell/open", { cookie: p.cookie, body: { insats: 50 } });
const challenge = (p, to) => t.request("POST", "/api/duell/challenges", { cookie: p.cookie, body: { opponentUserId: to.userId, insats: 50 } });
const bot = (p) => t.request("POST", "/api/duell/botduell", { cookie: p.cookie });
const take = (p, id) => t.request("POST", `/api/duell/open/${id}/take`, { cookie: p.cookie });
const accept = (p, id) => t.request("POST", `/api/duell/challenges/${id}/accept`, { cookie: p.cookie });

test("creating an Öppen utmaning, an Utmaning till en spelare and a Botduell all need a complete Lineup", async () => {
  for (const res of [await open(alice), await challenge(alice, bob), await bot(alice)]) {
    assert.equal(res.status, 409);
    assert.match(res.body.message, /Lineup/);
  }
  give(alice, FIVE);
  assert.equal((await open(alice)).status, 201);
  assert.equal((await challenge(alice, bob)).status, 201);
  assert.equal((await bot(alice)).status, 201);
});

test("taking an Öppen utmaning and accepting an Utmaning need a complete Lineup", async () => {
  give(alice, FIVE);
  const o = (await open(alice)).body.duellId;
  const c = (await challenge(alice, bob)).body.duellId;
  assert.equal((await take(bob, o)).status, 409);
  assert.equal((await accept(bob, c)).status, 409);
  give(bob, FIVE);
  assert.equal((await take(bob, o)).status, 200);
  assert.equal((await accept(bob, c)).status, 200);
});

test("a Duell in progress continues when a Lineup Card leaves the Collection", async () => {
  give(alice, FIVE);
  const id = (await bot(alice)).body.duellId;
  t.db.prepare("DELETE FROM owned_cards WHERE user_id = ? AND card_id = 'a1'").run(alice.userId);
  const res = await t.request("POST", `/api/duell/${id}/play`, { cookie: alice.cookie, body: { spelkort: 1 } });
  assert.equal(res.status, 200);
});
