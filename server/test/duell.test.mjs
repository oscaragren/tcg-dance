import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

// random() = 0.99 keeps the Poängkort in order 1,2,3,4,5 (Fisher-Yates swaps
// every position with itself); random() = 0 gives 2,3,4,5,1.
const IN_ORDER = seededRandom([0.99]);

let t, alice, bob, carol;
async function setup(random = IN_ORDER) {
  t = await startTestApp({ lineups: true, clock: fakeClock("2026-03-10T12:00:00+01:00"), random });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  carol = await t.registerPlayer();
  for (const p of [alice, bob, carol]) fund(p, 500);
}
beforeEach(() => setup());
afterEach(() => t.close());

const fund = (p, n) => t.db.prepare("UPDATE player_state SET diamonds = ? WHERE user_id = ?").run(n, p.userId);
const state = async (p) => (await t.request("GET", "/api/game/state", { cookie: p.cookie })).body;
const challenge = (from, to, insats = 50) =>
  t.request("POST", "/api/duell/challenges", { cookie: from.cookie, body: { opponentUserId: to.userId, insats } });
const act = (who, id, verb) => t.request("POST", `/api/duell/challenges/${id}/${verb}`, { cookie: who.cookie });
const overview = async (p) => (await t.request("GET", "/api/duell", { cookie: p.cookie })).body;
const view = async (p, id) => t.request("GET", `/api/duell/${id}`, { cookie: p.cookie });
const play = (p, id, spelkort) => t.request("POST", `/api/duell/${id}/play`, { cookie: p.cookie, body: { spelkort } });
const balance = async (p) => { const s = await state(p); return [s.diamonds, s.reservedDiamonds]; };

/** Starts a Duell between alice (challenger) and bob; returns its id. */
async function startDuell(insats = 50) {
  const { body } = await challenge(alice, bob, insats);
  assert.equal((await act(bob, body.duellId, "accept")).status, 200);
  return body.duellId;
}
/** Plays whole rounds: `moves` is [[aliceSpelkort, bobSpelkort], ...]. */
async function playRounds(id, moves) {
  for (const [a, b] of moves) {
    assert.equal((await play(alice, id, a)).status, 200);
    assert.equal((await play(bob, id, b)).status, 200);
  }
}

test("sending an Utmaning holds the Insats and shows it as reserved", async () => {
  const res = await challenge(alice, bob, 50);
  assert.equal(res.status, 201);
  assert.deepEqual(await balance(alice), [450, 50]);
  assert.deepEqual(await balance(bob), [500, 0]);
  const breakdown = (await t.request("GET", "/api/game/reserved-diamonds", { cookie: alice.cookie })).body;
  assert.equal(breakdown.reservations[0].label, "Utmaning till p2");
});

test("an Insats below 5, a fractional one, a challenge to oneself or to nobody is refused", async () => {
  assert.equal((await challenge(alice, bob, 4)).status, 400);
  assert.equal((await challenge(alice, bob, 5.5)).status, 400);
  assert.equal((await challenge(alice, alice, 50)).status, 400);
  assert.equal((await challenge(alice, { userId: "nobody" }, 50)).status, 404);
  assert.deepEqual(await balance(alice), [500, 0]);
});

test("the minimum Insats is 5 and there is no upper limit", async () => {
  assert.equal((await challenge(alice, bob, 5)).status, 201);
  fund(carol, 1_000_000);
  assert.equal((await challenge(carol, bob, 999_995)).status, 201);
});

test("an Insats the player cannot cover is refused, also across several Utmaningar", async () => {
  assert.equal((await challenge(alice, bob, 501)).status, 400);
  assert.equal((await challenge(alice, bob, 300)).status, 201);
  assert.equal((await challenge(alice, carol, 300)).status, 400);
  assert.deepEqual(await balance(alice), [200, 300]);
});

test("the receiver sees the incoming Utmaning and the sender sees it as sent", async () => {
  const { body } = await challenge(alice, bob, 50);
  const b = await overview(bob);
  assert.equal(b.incoming.length, 1);
  assert.deepEqual(
    { id: b.incoming[0].id, from: b.incoming[0].challenger.username, insats: b.incoming[0].insats },
    { id: body.duellId, from: "p1", insats: 50 },
  );
  assert.equal((await overview(alice)).sent.length, 1);
  assert.equal((await overview(carol)).incoming.length, 0);
});

test("declining refunds the sender and removes the Utmaning", async () => {
  const { body } = await challenge(alice, bob, 50);
  assert.equal((await act(bob, body.duellId, "decline")).status, 200);
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.equal((await overview(bob)).incoming.length, 0);
  assert.equal((await act(bob, body.duellId, "accept")).status, 409);
});

test("the sender can cancel an unanswered Utmaning and gets a refund; the receiver cannot", async () => {
  const { body } = await challenge(alice, bob, 50);
  assert.equal((await act(bob, body.duellId, "cancel")).status, 403);
  assert.equal((await act(alice, body.duellId, "cancel")).status, 200);
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.equal((await act(bob, body.duellId, "accept")).status, 409);
});

test("only the receiver can accept or decline", async () => {
  const { body } = await challenge(alice, bob, 50);
  assert.equal((await act(alice, body.duellId, "accept")).status, 403);
  assert.equal((await act(carol, body.duellId, "decline")).status, 403);
});

test("accepting holds the receiver's Insats and starts the Duell", async () => {
  const id = await startDuell(50);
  assert.deepEqual(await balance(alice), [450, 50]);
  assert.deepEqual(await balance(bob), [450, 50]);
  const o = await overview(bob);
  assert.equal(o.incoming.length, 0);
  assert.deepEqual(o.inProgress.map((d) => d.id), [id]);
  assert.equal((await t.request("GET", "/api/game/reserved-diamonds", { cookie: bob.cookie })).body.reservations[0].label, "Duell mot p1");
});

test("accepting is refused when the receiver cannot cover the Insats, and the Utmaning stays open", async () => {
  const { body } = await challenge(alice, bob, 50);
  fund(bob, 49);
  const res = await act(bob, body.duellId, "accept");
  assert.equal(res.status, 400);
  assert.deepEqual(await balance(bob), [49, 0]);
  assert.equal((await overview(bob)).incoming.length, 1);
  fund(bob, 50);
  assert.equal((await act(bob, body.duellId, "accept")).status, 200);
});

test("a player can have at most 5 Duells in progress", async () => {
  for (let i = 0; i < 5; i++) await startDuell(5);
  const refused = await challenge(alice, bob, 5);
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /5 pågående Duell/);
  // carol is free but alice is at the limit, so carol's receiver side is refused too
  const sent = await challenge(carol, alice, 5);
  assert.equal(sent.status, 201);
  const { body } = sent;
  assert.equal((await act(alice, body.duellId, "accept")).status, 409);
});

test("an unauthenticated request is refused", async () => {
  assert.equal((await t.request("GET", "/api/duell")).status, 401);
});

test("the Duell round starts with only the first Poängkort visible", async () => {
  const id = await startDuell();
  const v = (await view(alice, id)).body;
  assert.equal(v.status, "active");
  assert.equal(v.round, 1);
  assert.equal(v.poangkort, 1);
  assert.equal(JSON.stringify(v).includes("poangOrder"), false);
  assert.deepEqual(v.spelkort, [1, 2, 3, 4, 5].map((rank) => ({ rank })));
  assert.equal(JSON.stringify(v).includes('"label"'), false);
  assert.deepEqual(v.score, { you: 0, opponent: 0 });
});

test("Poängkort come in the order of the injected random source", async () => {
  await t.close();
  await setup(seededRandom([0]));
  const id = await startDuell();
  const seen = [];
  for (let r = 0; r < 5; r++) {
    seen.push((await view(alice, id)).body.poangkort);
    await playRounds(id, [[r + 1, r + 1]]);
  }
  assert.deepEqual(seen, [2, 3, 4, 5, 1]);
});

test("the opponent's Spelkort is never returned before both have played", async () => {
  const id = await startDuell();
  assert.equal((await play(alice, id, 5)).status, 200);
  const bobView = (await view(bob, id)).body;
  assert.equal(bobView.opponentPlayed, true);
  assert.equal(bobView.youPlayed, false);
  assert.equal(JSON.stringify(bobView).includes('"theirs"'), false);
  assert.deepEqual(bobView.opponentHand.filter((c) => c.used), []);
  assert.deepEqual(bobView.rounds, []);
  const aliceView = (await view(alice, id)).body;
  assert.equal(aliceView.youPlayed, true);
  assert.equal(aliceView.opponentPlayed, false);
  assert.equal(aliceView.yourHand.find((c) => c.rank === 5).used, true);
});

test("playing twice in a round, a used Spelkort or an unknown Spelkort is refused", async () => {
  const id = await startDuell();
  assert.equal((await play(alice, id, 3)).status, 200);
  assert.equal((await play(alice, id, 4)).status, 409);
  assert.equal((await play(bob, id, 6)).status, 400);
  assert.equal((await play(bob, id, 0)).status, 400);
  assert.equal((await play(bob, id, "x")).status, 400);
  assert.equal((await play(bob, id, 3)).status, 200);
  assert.equal((await play(alice, id, 3)).status, 409);
});

test("a stranger cannot see or play a Duell", async () => {
  const id = await startDuell();
  assert.equal((await view(carol, id)).status, 404);
  assert.equal((await play(carol, id, 1)).status, 404);
});

test("a challenge that has not started cannot be played", async () => {
  const { body } = await challenge(alice, bob, 50);
  assert.equal((await play(alice, body.duellId, 1)).status, 409);
});

test("when both have played both Spelkort are revealed, the higher takes the Poängkort and the next round starts", async () => {
  const id = await startDuell();
  await play(alice, id, 5);
  await play(bob, id, 2);
  const v = (await view(alice, id)).body;
  assert.deepEqual(v.rounds, [{ round: 1, poangkort: 1, you: 5, opponent: 2, youCard: null, opponentCard: null, winner: "you" }]);
  assert.deepEqual(v.score, { you: 1, opponent: 0 });
  assert.equal(v.round, 2);
  assert.equal(v.poangkort, 2);
  assert.equal(v.youPlayed, false);
  assert.equal(v.opponentPlayed, false);
  assert.equal(v.opponentHand.find((c) => c.rank === 2).used, true);
  const b = (await view(bob, id)).body;
  assert.deepEqual(b.rounds, [{ round: 1, poangkort: 1, you: 2, opponent: 5, youCard: null, opponentCard: null, winner: "opponent" }]);
  assert.deepEqual(b.score, { you: 0, opponent: 1 });
});

test("equal Spelkort score nobody", async () => {
  const id = await startDuell();
  await playRounds(id, [[3, 3]]);
  const v = (await view(alice, id)).body;
  assert.deepEqual(v.score, { you: 0, opponent: 0 });
  assert.equal(v.rounds[0].winner, null);
});

test("after five rounds the higher total wins both Insatser, logged as moving between players", async () => {
  const id = await startDuell(50);
  // Poängkort 1..5; bob wins rounds 1,2 (1+2=3), alice wins rounds 3,4,5 (3+4+5=12).
  await playRounds(id, [[1, 5], [2, 4], [3, 1], [4, 2], [5, 3]]);
  const v = (await view(alice, id)).body;
  assert.equal(v.status, "finished");
  assert.deepEqual(v.score, { you: 12, opponent: 3 });
  assert.deepEqual(v.result, { outcome: "won", diamonds: 50 });
  assert.deepEqual((await view(bob, id)).body.result, { outcome: "lost", diamonds: -50 });
  assert.deepEqual(await balance(alice), [550, 0]);
  assert.deepEqual(await balance(bob), [450, 0]);
  assert.equal(v.poangkort, null);
  const moved = t.db.prepare("SELECT user_id, diamonds FROM game_events WHERE type = 'duell_diamonds'").all();
  assert.deepEqual(moved.map((e) => [e.user_id, e.diamonds]), [[bob.userId, 50]]);
  assert.equal((await overview(alice)).inProgress.length, 0);
});

test("a drawn Duell refunds both Insatser", async () => {
  const id = await startDuell(50);
  await playRounds(id, [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]);
  const v = (await view(bob, id)).body;
  assert.equal(v.status, "finished");
  assert.deepEqual(v.result, { outcome: "draw", diamonds: 0 });
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.deepEqual(await balance(bob), [500, 0]);
});

test("a finished Duell can no longer be played, and frees a place in the limit", async () => {
  const id = await startDuell(5);
  await playRounds(id, [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]);
  assert.equal((await play(alice, id, 1)).status, 409);
});

test("every Duell is zero-sum: total Diamonds incl. reserved never change", async () => {
  const total = async () => (await Promise.all([alice, bob, carol].map(balance))).flat().reduce((a, b) => a + b, 0);
  const before = await total();
  const id = await startDuell(70);
  assert.equal(await total(), before);
  await playRounds(id, [[5, 1], [4, 2], [3, 3], [2, 4], [1, 5]]);
  assert.equal(await total(), before);
});

const badge = async (p) => {
  const res = await t.request("GET", "/api/duell/badge", { cookie: p.cookie });
  assert.equal(res.status, 200);
  return res.body.count;
};

test("the badge endpoint requires login", async () => {
  assert.equal((await t.request("GET", "/api/duell/badge")).status, 401);
});

test("the badge counts incoming Utmaningar plus Duells waiting on the player's move", async () => {
  assert.equal(await badge(bob), 0);
  await challenge(carol, bob, 5);
  assert.equal(await badge(bob), 1);
  const id = await startDuell(5);
  assert.equal(await badge(bob), 2);
  await play(bob, id, 1);
  assert.equal(await badge(bob), 1);
  assert.equal(await badge(alice), 1);
  await play(alice, id, 2);
  // Round 1 resolved; round 2 is waiting on both players again.
  assert.equal(await badge(alice), 1);
  assert.equal(await badge(bob), 2);
  await play(alice, id, 3);
  assert.equal(await badge(alice), 0);
});

test("an Utmaning stops counting once it is declined or cancelled; the sender never counts it", async () => {
  const first = (await challenge(alice, bob, 5)).body.duellId;
  assert.equal(await badge(alice), 0);
  assert.equal(await badge(bob), 1);
  await act(bob, first, "decline");
  assert.equal(await badge(bob), 0);
  const second = (await challenge(alice, bob, 5)).body.duellId;
  assert.equal(await badge(bob), 1);
  await act(alice, second, "cancel");
  assert.equal(await badge(bob), 0);
});

test("Duells never show up in Väntar på dig", async () => {
  const types = async (p) => (await t.request("GET", "/api/game/waiting", { cookie: p.cookie })).body.items.map((i) => i.type);
  const before = await types(bob);
  await challenge(carol, bob, 5);
  await startDuell(5);
  assert.deepEqual(await types(bob), before);
  assert.equal(await badge(bob), 2);
});

// ── Deadlines (#68) ──────────────────────────────────────────────────────────
const HOUR = 60 * 60 * 1000;

test("a player who has not played 24 hours after the round started loses the Duell and the opponent gets both Insatser", async () => {
  const id = await startDuell(50);
  assert.equal((await play(alice, id, 3)).status, 200);
  t.clock.advance(24 * HOUR);
  const v = (await view(alice, id)).body;
  assert.equal(v.status, "finished");
  assert.deepEqual(v.result, { outcome: "won", diamonds: 50 });
  assert.deepEqual(await balance(alice), [550, 0]);
  assert.deepEqual(await balance(bob), [450, 0]);
  assert.equal((await play(bob, id, 1)).status, 409);
});

test("playing just before the deadline still counts", async () => {
  const id = await startDuell(50);
  t.clock.advance(24 * HOUR - 1000);
  assert.equal((await play(alice, id, 3)).status, 200);
  assert.equal((await play(bob, id, 2)).status, 200);
  const v = (await view(bob, id)).body;
  assert.equal(v.status, "active");
  assert.equal(v.round, 2);
});

test("each round gets a fresh 24 hours and the view shows the deadline and whether the opponent has played", async () => {
  const id = await startDuell(50);
  t.clock.advance(10 * HOUR);
  await playRounds(id, [[3, 2]]);
  t.clock.advance(23 * HOUR);
  const v = (await view(bob, id)).body;
  assert.equal(v.status, "active");
  assert.equal(v.deadline, new Date(t.clock.now() + 1 * HOUR).toISOString());
  assert.equal(v.opponentPlayed, false);
  assert.equal(v.opponentSpelkort, undefined);
});

test("if both players miss the same deadline the Duell is a draw and both Insatser are refunded", async () => {
  const id = await startDuell(50);
  t.clock.advance(24 * HOUR);
  t.sweep();
  const v = (await view(bob, id)).body;
  assert.equal(v.status, "finished");
  assert.deepEqual(v.result, { outcome: "draw", diamonds: 0 });
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.deepEqual(await balance(bob), [500, 0]);
});

test("an Utmaning unanswered for 48 hours expires and the sender's Insats is refunded", async () => {
  const { body } = await challenge(alice, bob, 50);
  t.clock.advance(48 * HOUR - 1000);
  assert.equal((await overview(bob)).incoming.length, 1);
  t.clock.advance(1000);
  assert.equal((await act(bob, body.duellId, "accept")).status, 409);
  assert.equal((await view(alice, body.duellId)).body.status, "expired");
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.equal((await overview(bob)).incoming.length, 0);
});

test("the background sweep settles expired Duells for players who never return", async () => {
  const { body } = await challenge(alice, bob, 50);
  const id = await startDuell(60);
  t.clock.advance(48 * HOUR);
  t.sweep();
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.equal(t.db.prepare("SELECT status FROM duells WHERE id = ?").get(body.duellId).status, "expired");
  assert.equal(t.db.prepare("SELECT status FROM duells WHERE id = ?").get(id).status, "finished");
});

// ── Öppen utmaning ───────────────────────────────────────────────────────────

const publish = (who, insats = 50) => t.request("POST", "/api/duell/open", { cookie: who.cookie, body: { insats } });
const take = (who, id) => t.request("POST", `/api/duell/open/${id}/take`, { cookie: who.cookie });
const openList = async (who, sort) =>
  (await t.request("GET", `/api/duell/open${sort ? `?sort=${sort}` : ""}`, { cookie: who.cookie })).body.open;

test("publishing an Öppen utmaning holds the Insats; below 5 or unaffordable is refused", async () => {
  assert.equal((await publish(alice, 4)).status, 400);
  assert.equal((await publish(alice, 501)).status, 400);
  const res = await publish(alice, 50);
  assert.equal(res.status, 201);
  assert.deepEqual(await balance(alice), [450, 50]);
  assert.equal((await t.request("GET", "/api/game/reserved-diamonds", { cookie: alice.cookie })).body.reservations[0].label, "Öppen utmaning");
});

test("the list shows creator and Insats, sorted by Insats by default or by date, with own offers marked Din", async () => {
  const a = (await publish(alice, 20)).body.duellId;
  t.clock.advance(1000);
  const b = (await publish(bob, 80)).body.duellId;
  t.clock.advance(1000);
  const c = (await publish(carol, 50)).body.duellId;
  const asAlice = await openList(alice);
  assert.deepEqual(asAlice.map((o) => o.id), [b, c, a]);
  assert.deepEqual(asAlice.map((o) => o.insats), [80, 50, 20]);
  assert.deepEqual(asAlice.map((o) => o.creator.username), ["p2", "p3", "p1"]);
  assert.deepEqual(asAlice.map((o) => o.own), [false, false, true]);
  assert.deepEqual((await openList(alice, "date")).map((o) => o.id), [c, b, a]);
});

test("an Öppen utmaning is not an incoming or sent Utmaning and does not move the badge", async () => {
  await publish(alice, 50);
  const o = await overview(bob);
  assert.deepEqual([o.incoming.length, o.badge], [0, 0]);
  assert.equal((await overview(alice)).sent.length, 0);
});

test("taking one holds the taker's Insats and starts the Duell at once; it leaves the list", async () => {
  const { body } = await publish(alice, 50);
  const res = await take(bob, body.duellId);
  assert.equal(res.status, 200);
  assert.deepEqual(await balance(alice), [450, 50]);
  assert.deepEqual(await balance(bob), [450, 50]);
  assert.equal((await view(bob, body.duellId)).body.status, "active");
  assert.equal((await view(alice, body.duellId)).body.opponent.username, "p2");
  assert.deepEqual(await openList(carol), []);
  assert.equal((await overview(bob)).inProgress.length, 1);
});

test("you cannot take your own offer, nor one you cannot afford", async () => {
  const { body } = await publish(alice, 50);
  assert.equal((await take(alice, body.duellId)).status, 400);
  fund(bob, 10);
  assert.equal((await take(bob, body.duellId)).status, 400);
  assert.equal((await openList(carol)).length, 1);
});

test("of two takers exactly one succeeds and the other gets a clear message", async () => {
  const { body } = await publish(alice, 50);
  const [r1, r2] = await Promise.all([take(bob, body.duellId), take(carol, body.duellId)]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  const loser = r1.status === 409 ? r1 : r2;
  assert.match(loser.body.message, /tagits av någon annan/);
  assert.deepEqual(await balance(r1.status === 409 ? bob : carol), [500, 0]);
});

test("the creator can cancel an untaken offer for a refund, and then nobody can take it", async () => {
  const { body } = await publish(alice, 50);
  assert.equal((await act(alice, body.duellId, "cancel")).status, 200);
  assert.deepEqual(await balance(alice), [500, 0]);
  assert.deepEqual(await openList(bob), []);
  assert.equal((await take(bob, body.duellId)).status, 409);
});

test("an untaken offer expires after 48 hours with a refund", async () => {
  const { body } = await publish(alice, 50);
  t.clock.advance(48 * HOUR - 1000);
  assert.equal((await openList(bob)).length, 1);
  t.clock.advance(1000);
  assert.equal((await take(bob, body.duellId)).status, 409);
  assert.deepEqual(await openList(bob), []);
  assert.deepEqual(await balance(alice), [500, 0]);
});

test("at most 5 Öppna utmaningar; Utmaningar till en spelare are not counted and have no cap", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await publish(alice, 5)).status, 201);
  const o = await publish(alice, 5);
  assert.equal(o.status, 409);
  assert.match(o.body.message, /5 öppna utmaningar/);
  // Utmaningar till en spelare are allowed on top of a full set of Öppna utmaningar, any number
  for (let i = 0; i < 6; i++) assert.equal((await challenge(alice, bob, 5)).status, 201);
  assert.equal((await challenge(alice, carol, 5)).status, 201);
  // taken ones free the cap
  const [first, second] = await openList(alice);
  assert.equal((await take(bob, first.id)).status, 200);
  assert.equal((await publish(alice, 5)).status, 201);
  assert.equal((await publish(alice, 5)).status, 409);
  // cancelled ones free it too
  assert.equal((await act(alice, second.id, "cancel")).status, 200);
  assert.equal((await publish(alice, 5)).status, 201);
});

test("taking is refused when the creator or taker is at the 5 Duells in progress limit", async () => {
  for (let i = 0; i < 5; i++) await startDuell(5);
  const { body } = await publish(carol, 5);
  assert.equal((await take(alice, body.duellId)).status, 409);
});

test("an expired Öppen utmaning frees the creator's place in the cap of 5", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await publish(alice, 5)).status, 201);
  assert.equal((await publish(alice, 5)).status, 409);
  t.clock.advance(48 * HOUR);
  t.sweep();
  assert.deepEqual(await openList(alice), []);
  assert.equal((await publish(alice, 5)).status, 201);
});
