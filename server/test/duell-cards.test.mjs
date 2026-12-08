import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp, TEST_CATALOG } from "./harness.mjs";

const IDS = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"];
const CATALOG = {
  ...TEST_CATALOG,
  cards: IDS.map((id) => ({ id, collectionId: "test", rarity: "common", name: id.toUpperCase() })),
};
// Peppe's five Cards are drawn first, then the Poängkort shuffle (in order 1..5), then the bot's picks (weakest unused).
const PEPPE_DRAWS = [0.1, 0.3, 0.5, 0.7, 0.9];
const SHUFFLE_IN_ORDER = [0.99, 0.99, 0.99, 0.99];

let t, alice, bob;
async function setup(random = seededRandom([0.99])) {
  t = await startTestApp({ clock: fakeClock("2026-03-10T12:00:00+01:00"), random, catalog: CATALOG });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  const give = t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, ?)");
  for (const c of ["a1", "a2", "a3", "a4", "a5", "a6"]) give.run(alice.userId, c);
  for (const c of ["a3", "a4", "a5", "a6", "a7", "a8"]) give.run(bob.userId, c);
  t.lineupBoot(); // alice: a2..a6 in slots 1-5, bob: a4..a8
  for (const p of [alice, bob]) t.db.prepare("UPDATE player_state SET diamonds = 500 WHERE user_id = ?").run(p.userId);
}
beforeEach(() => setup());
afterEach(() => t.close());

const req = (method, path, p, body) => t.request(method, path, { cookie: p.cookie, body });
const setLineup = async (p, cards) => assert.equal((await req("PUT", "/api/duell/lineup", p, { cards })).status, 200);
const view = async (p, id) => (await req("GET", `/api/duell/${id}`, p)).body;
const play = (p, id, spelkort) => req("POST", `/api/duell/${id}/play`, p, { spelkort });
const cardIds = (hand) => hand.map((h) => h.card?.id ?? null);
const challenge = async () => (await req("POST", "/api/duell/challenges", alice, { opponentUserId: bob.userId, insats: 5 })).body.duellId;
const accept = (id) => req("POST", `/api/duell/challenges/${id}/accept`, bob);
const started = async () => {
  const id = await challenge();
  assert.equal((await accept(id)).status, 200);
  return id;
};

test("a played round keeps its Card when the Lineup changes or the Card leaves", async () => {
  const id = await started();
  await play(alice, id, 3); // alice's slot 3 is a4
  await play(bob, id, 2); // bob's slot 2 is a5
  let v = await view(alice, id);
  assert.equal(v.rounds[0].youCard.id, "a4");
  assert.equal(v.rounds[0].opponentCard.id, "a5");
  await setLineup(alice, ["a1", "a2", "a3", "a6", "a5"]);
  t.db.prepare("DELETE FROM owned_cards WHERE user_id = ? AND card_id = 'a5'").run(bob.userId);
  v = await view(alice, id);
  assert.equal(v.rounds[0].youCard.id, "a4");
  assert.equal(v.rounds[0].opponentCard.id, "a5");
  assert.equal(v.yourHand[2].card.id, "a4"); // a used Spelkort keeps the snapshot too
  assert.equal(v.yourHand[3].card.id, "a6"); // unplayed ones follow the current Lineup
});

test("an unplayed Spelkort whose slot is empty has no Card, and the Duell carries on", async () => {
  const id = await started();
  t.db.prepare("DELETE FROM owned_cards WHERE user_id = ? AND card_id = 'a2'").run(alice.userId);
  const v = await view(alice, id);
  assert.deepEqual(cardIds(v.yourHand), [null, "a3", "a4", "a5", "a6"]);
  assert.equal((await play(alice, id, 1)).status, 200);
  await play(bob, id, 1);
  const after = await view(alice, id);
  assert.equal(after.rounds[0].youCard, null);
  assert.equal(after.rounds[0].you, 1);
});

test("the opponent shows numbers only: a Card appears once its Spelkort is played, and the pick stays secret", async () => {
  const id = await challenge();
  assert.equal((await req("POST", "/api/duell/open", alice, { insats: 5 })).status, 201);
  assert.deepEqual(cardIds((await view(bob, id)).opponentHand), [null, null, null, null, null]);
  assert.deepEqual(cardIds((await view(alice, id)).opponentHand), [null, null, null, null, null]);
  for (const text of [JSON.stringify((await req("GET", "/api/duell/open", bob)).body), JSON.stringify((await req("GET", "/api/duell", bob)).body)]) {
    for (const c of ["a2", "a3", "a4", "a5", "a6"]) assert.ok(!text.includes(`"${c}"`), `${c} leaked`);
  }

  assert.equal((await accept(id)).status, 200);
  const v = await view(bob, id);
  assert.deepEqual(v.opponentHand.map((h) => h.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(cardIds(v.opponentHand), [null, null, null, null, null]);
  await play(alice, id, 5); // bob must not learn which Spelkort
  const secret = await view(bob, id);
  assert.equal(secret.opponentPlayed, true);
  assert.ok(secret.opponentHand.every((h) => !h.used && h.card === null));
  assert.equal(secret.rounds.length, 0);
  await play(bob, id, 1);
  const shown = await view(bob, id);
  assert.equal(shown.opponentHand[4].used, true);
  assert.equal(shown.rounds[0].opponentCard.id, "a6");
  assert.deepEqual(cardIds(shown.opponentHand), [null, null, null, null, "a6"]);
});

test("Peppe has five different Cards from the pool in a Botduell, and the rules are unchanged", async () => {
  await t.close();
  await setup(seededRandom([...PEPPE_DRAWS, ...SHUFFLE_IN_ORDER, 0, 0, 0, 0, 0]));
  const { body } = await req("POST", "/api/duell/botduell", alice);
  const v = await view(alice, body.duellId);
  assert.deepEqual(cardIds(v.opponentHand), [null, null, null, null, null]);
  assert.equal(v.opponent.username, "Peppe");
  for (const spelkort of [5, 4, 3, 2, 1]) assert.equal((await play(alice, body.duellId, spelkort)).status, 200);
  const after = await view(alice, body.duellId);
  const ids = cardIds(after.opponentHand); // all five played, so all five show
  assert.equal(new Set(ids).size, 5);
  assert.ok(ids.every((c) => IDS.includes(c)));
  assert.equal(after.rounds[0].opponentCard.id, ids[0]); // the bot played its Spelkort 1
  assert.equal(after.rounds[0].winner, "you");
});

test("a round from before Cards were stored shows the number only", async () => {
  const id = await started();
  await play(alice, id, 2);
  await play(bob, id, 1);
  t.db.prepare("UPDATE duell_rounds SET challenger_card = NULL, opponent_card = NULL WHERE duell_id = ?").run(id);
  const v = await view(alice, id);
  assert.equal(v.rounds[0].you, 2);
  assert.equal(v.rounds[0].youCard, null);
  assert.equal(v.rounds[0].opponentCard, null);
});
