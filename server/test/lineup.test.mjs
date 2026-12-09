import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp, TEST_CATALOG } from "./harness.mjs";

// Six Cards with one Copy each and a one-Card Pack: with random()=0 every Pack
// yields the next Card in id order (a1, a2, ...), so the gain order is known.
const CATALOG = {
  ...TEST_CATALOG,
  cards: [
    ...["a1", "a2", "a3", "a4", "a5", "a6"].map((id) => ({ id, collectionId: "test", rarity: "common", name: id })),
    { id: "jul", collectionId: "test", rarity: "julkort", name: "jul" },
  ],
  collections: [{ id: "test", label: "Test", pack: { label: "Test pack", cardCount: 1, price: 10 } }],
  copiesPerRarity: { common: 1, rare: 1, epic: 1, legendary: 1, special: 1 },
};

let t, alice, bob;
beforeEach(async () => {
  t = await startTestApp({ clock: fakeClock("2026-03-10T12:00:00+01:00"), random: seededRandom([0]), catalog: CATALOG });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
});
afterEach(() => t.close());

const buy = async (p, n = 1) => {
  for (let i = 0; i < n; i++) {
    const res = await t.request("POST", "/api/game/buy-pack", { cookie: p.cookie, body: { collectionId: "test", quantity: 1 } });
    assert.equal(res.status, 200);
  }
};
const getLineup = (p) => t.request("GET", "/api/duell/lineup", { cookie: p.cookie });
const replace = (p, cards) => t.request("PUT", "/api/duell/lineup", { cookie: p.cookie, body: { cards } });
const setSlot = (p, slot, cardId) => t.request("PUT", `/api/duell/lineup/${slot}`, { cookie: p.cookie, body: { cardId } });
const cards = async (p) => (await getLineup(p)).body.cards;

test("fewer than five different Cards means no Lineup, the fifth fills it with the five most recent, oldest in slot 1", async () => {
  await buy(alice, 4);
  assert.deepEqual(await cards(alice), [null, null, null, null, null]);
  assert.equal((await getLineup(alice)).body.complete, false);
  await buy(alice, 1);
  assert.deepEqual(await cards(alice), ["a1", "a2", "a3", "a4", "a5"]);
  assert.equal((await getLineup(alice)).body.complete, true);
  await buy(alice, 1); // a sixth Card does not touch an existing Lineup
  assert.deepEqual(await cards(alice), ["a1", "a2", "a3", "a4", "a5"]);
});

test("boot gives existing players their five most recent Cards, and is safe to repeat", async () => {
  const give = t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, ?)");
  for (const c of ["a1", "a2", "a3", "a4", "a5", "a6"]) give.run(alice.userId, c);
  for (const c of ["a1", "a1", "a2"]) give.run(bob.userId, c); // too few different Cards
  t.lineupBoot();
  assert.deepEqual(await cards(alice), ["a2", "a3", "a4", "a5", "a6"]);
  assert.deepEqual(await cards(bob), [null, null, null, null, null]);
  await replace(alice, ["a6", "a5", "a4", "a3", "a2"]);
  t.lineupBoot();
  assert.deepEqual(await cards(alice), ["a6", "a5", "a4", "a3", "a2"]);
});

test("a Lineup can be replaced, but only with five different Cards the player owns", async () => {
  await buy(alice, 6);
  assert.equal((await replace(alice, ["a6", "a5", "a4", "a3", "a2"])).status, 200);
  assert.deepEqual(await cards(alice), ["a6", "a5", "a4", "a3", "a2"]);
  assert.equal((await replace(alice, ["a1", "a1", "a2", "a3", "a4"])).status, 400); // repeated
  assert.equal((await replace(alice, ["a1", "a2", "a3", "a4"])).status, 400); // too few
  assert.equal((await replace(alice, ["a1", "a2", "a3", "a4", "zz"])).status, 400); // unknown
  assert.deepEqual(await cards(alice), ["a6", "a5", "a4", "a3", "a2"]);
});

test("a Card the player does not own is refused", async () => {
  await buy(alice, 5);
  await buy(bob, 1); // bob owns a6
  assert.equal((await replace(alice, ["a1", "a2", "a3", "a4", "a6"])).status, 400);
  assert.equal((await setSlot(alice, 1, "a6")).status, 400);
});

test("picking a Card for a slot swaps it with the slot that held it", async () => {
  await buy(alice, 6);
  assert.deepEqual(await cards(alice), ["a1", "a2", "a3", "a4", "a5"]);
  assert.equal((await setSlot(alice, 1, "a3")).status, 200);
  assert.deepEqual(await cards(alice), ["a3", "a2", "a1", "a4", "a5"]);
  assert.equal((await setSlot(alice, 5, "a6")).status, 200); // a Card outside the Lineup replaces
  assert.deepEqual(await cards(alice), ["a3", "a2", "a1", "a4", "a6"]);
  assert.equal((await setSlot(alice, 6, "a1")).status, 400);
  assert.equal((await setSlot(alice, 1, "nope")).status, 400);
});

test("the Lineup can be changed during a Duell", async () => {
  await buy(alice, 5);
  t.db.prepare("UPDATE player_state SET diamonds = 500 WHERE user_id = ?").run(alice.userId);
  assert.equal((await t.request("POST", "/api/duell/botduell", { cookie: alice.cookie })).status, 201);
  assert.equal((await replace(alice, ["a5", "a4", "a3", "a2", "a1"])).status, 200);
});

test("trading a Lineup Card away empties its slot and the Trade still works", async () => {
  await buy(alice, 5);
  await buy(bob, 1); // bob owns a6
  const res = await t.request("POST", "/api/trade", { cookie: alice.cookie, body: { receiverUserId: bob.userId, offeredCardIds: ["a2"], requestedCardIds: ["a6"], offeredDiamonds: 0, requestedDiamonds: 0 } });
  assert.equal(res.status, 201);
  assert.equal((await t.request("POST", `/api/trade/${res.body.tradeId}/accept`, { cookie: bob.cookie })).status, 200);
  assert.deepEqual(await cards(alice), ["a1", null, "a3", "a4", "a5"]);
  assert.equal((await getLineup(alice)).body.complete, false);
  // an empty slot can be filled again with a Card the player owns
  assert.equal((await setSlot(alice, 2, "a1")).status, 200);
  assert.deepEqual(await cards(alice), [null, "a1", "a3", "a4", "a5"]);
});

test("a Julkort can't be put in a Lineup, and a Julkort already there is removed at boot", async () => {
  await buy(alice, 5);
  const grant = (cardId) => t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, ?)").run(alice.userId, cardId);
  grant("jul");
  assert.equal((await setSlot(alice, 1, "jul")).status, 400);
  assert.equal((await replace(alice, ["jul", "a2", "a3", "a4", "a5"])).status, 400);
  assert.deepEqual(await cards(alice), ["a1", "a2", "a3", "a4", "a5"]);
  t.db.prepare("UPDATE lineups SET card_id = 'jul' WHERE user_id = ? AND slot = 1").run(alice.userId);
  t.lineupBoot();
  assert.deepEqual(await cards(alice), [null, "a2", "a3", "a4", "a5"]);
  // Rounds already played keep the Spelkort but lose a Julkort skin.
  t.db.prepare("INSERT INTO duells (id, challenger_user_id, opponent_user_id, insats, status, created_at) VALUES ('d1', ?, ?, 1, 'finished', '2026-01-01')").run(alice.userId, alice.userId);
  t.db.prepare("INSERT INTO duell_rounds (duell_id, round_no, poangkort, started_at, challenger_spelkort, challenger_card) VALUES ('d1', 1, 1, '2026-01-01', 5, 'jul')").run();
  t.lineupBoot();
  assert.deepEqual(t.db.prepare("SELECT challenger_spelkort s, challenger_card c FROM duell_rounds WHERE duell_id = 'd1'").get(), { s: 5, c: null });
});
