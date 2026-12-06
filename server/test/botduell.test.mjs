import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

// The first four values draw Peppe's Cards (the default test catalog has four), the next four shuffle
// the Poängkort into 1,2,3,4,5; each later value is the bot's pick among its unused Spelkort
// (0 = its weakest unused one).
const PEPPE_DRAWS = [0, 0, 0, 0];
const SHUFFLE_IN_ORDER = [...PEPPE_DRAWS, 0.99, 0.99, 0.99, 0.99];
const BOT_WEAKEST_FIRST = [...SHUFFLE_IN_ORDER, 0, 0, 0, 0, 0]; // bot plays a, b, c, d, e
const HOUR = 3_600_000;

let t, clock, alice, bob;
async function setup(values = BOT_WEAKEST_FIRST) {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ lineups: true, clock, random: seededRandom(values) });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  for (const p of [alice, bob]) fund(p, 500);
}
beforeEach(() => setup());
afterEach(() => t.close());

const fund = (p, n) => t.db.prepare("UPDATE player_state SET diamonds = ? WHERE user_id = ?").run(n, p.userId);
const state = async (p) => (await t.request("GET", "/api/game/state", { cookie: p.cookie })).body;
const balance = async (p) => { const s = await state(p); return [s.diamonds, s.reservedDiamonds]; };
const startBot = (p) => t.request("POST", "/api/duell/botduell", { cookie: p.cookie });
const overview = async (p) => (await t.request("GET", "/api/duell", { cookie: p.cookie })).body;
const view = async (p, id) => (await t.request("GET", `/api/duell/${id}`, { cookie: p.cookie })).body;
const play = (p, id, spelkort) => t.request("POST", `/api/duell/${id}/play`, { cookie: p.cookie, body: { spelkort } });
const botStarted = async (p = alice) => {
  const res = await startBot(p);
  assert.equal(res.status, 201);
  return res.body.duellId;
};
/** Plays the five rounds; the bot plays a,b,c,d,e so the player wins a round when their Spelkort is higher. */
const playAll = async (id, spelkort) => { for (const s of spelkort) assert.equal((await play(alice, id, s)).status, 200); };

test("starting a Botduell holds exactly 10 Diamonds and shows the bot as Peppe", async () => {
  const id = await botStarted();
  assert.deepEqual(await balance(alice), [490, 10]);
  const v = await view(alice, id);
  assert.equal(v.status, "active");
  assert.equal(v.opponent.username, "Peppe");
  assert.equal(v.round, 1);
  assert.equal(v.insats, 10);
});

test("a player who cannot cover 10 Diamonds, or has a Botduell going, is refused", async () => {
  fund(bob, 9);
  assert.equal((await startBot(bob)).status, 400);
  assert.deepEqual(await balance(bob), [9, 0]);
  await botStarted();
  assert.equal((await startBot(alice)).status, 409);
  assert.deepEqual(await balance(alice), [490, 10]);
});

const realDuell = async (from, to) => {
  const { body } = await t.request("POST", "/api/duell/challenges", { cookie: from.cookie, body: { opponentUserId: to.userId, insats: 5 } });
  return { body, accept: () => t.request("POST", `/api/duell/challenges/${body.duellId}/accept`, { cookie: to.cookie }) };
};

test("a Botduell does not count towards the limit of 5 Duells in progress", async () => {
  await botStarted();
  for (let i = 0; i < 5; i++) assert.equal((await (await realDuell(alice, bob)).accept()).status, 200);
  assert.equal((await overview(alice)).inProgress.length, 6);
});

test("five Duells in progress do not block starting a Botduell", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await (await realDuell(alice, bob)).accept()).status, 200);
  assert.equal((await startBot(alice)).status, 201);
});

test("the bot's Spelkort is revealed together with the player's, never before", async () => {
  const id = await botStarted();
  const before = JSON.stringify(await view(alice, id));
  assert.ok(!/"opponent":\s*1\b/.test(before)); // no round shows the bot's card yet
  const v0 = await view(alice, id);
  assert.deepEqual(v0.rounds, []);
  assert.deepEqual(v0.opponentHand.filter((s) => s.used), []);
  await play(alice, id, 3);
  const v1 = await view(alice, id);
  assert.deepEqual(v1.rounds.map(({ round, poangkort, you, opponent, winner }) => ({ round, poangkort, you, opponent, winner })), [{ round: 1, poangkort: 1, you: 3, opponent: 1, winner: "you" }]);
  assert.equal(v1.round, 2);
  assert.equal(v1.youPlayed, false);
  assert.deepEqual(v1.opponentHand.filter((s) => s.used).map((s) => s.rank), [1]);
});

test("the bot picks uniformly among its unused Spelkort from the injected random source", async () => {
  await t.close();
  // Picks the strongest unused one every time: e, d, c, b, a.
  await setup([...SHUFFLE_IN_ORDER, 0.99, 0.99, 0.99, 0.99, 0.99]);
  const id = await botStarted();
  await playAll(id, [1, 1, 1, 1, 1].map((_, i) => i + 1)); // player plays a..e
  const v = await view(alice, id);
  assert.deepEqual(v.rounds.map((r) => r.opponent), [5, 4, 3, 2, 1]);
});

test("a win pays back 12 Diamonds", async () => {
  const id = await botStarted();
  await playAll(id, [2, 3, 4, 5, 1]); // bot a,b,c,d,e: player takes 1+2+3+4, loses 5
  const v = await view(alice, id);
  assert.deepEqual(v.result, { outcome: "won", diamonds: 2 });
  assert.deepEqual(await balance(alice), [502, 0]);
});

test("a draw returns the 10 Diamonds", async () => {
  const id = await botStarted();
  await playAll(id, [1, 2, 3, 4, 5]); // equal every round
  assert.deepEqual((await view(alice, id)).result, { outcome: "draw", diamonds: 0 });
  assert.deepEqual(await balance(alice), [500, 0]);
});

test("a loss keeps the 10 Diamonds", async () => {
  const id = await botStarted();
  await playAll(id, [5, 4, 3, 2, 1]); // takes 1+2, loses 4 and 5
  assert.deepEqual((await view(alice, id)).result, { outcome: "lost", diamonds: -10 });
  assert.deepEqual(await balance(alice), [490, 0]);
});

test("missing the 24-hour round deadline loses the Botduell", async () => {
  const id = await botStarted();
  await play(alice, id, 1);
  clock.advance(24 * HOUR);
  assert.deepEqual((await view(alice, id)).result, { outcome: "lost", diamonds: -10 });
  assert.deepEqual(await balance(alice), [490, 0]);
});

test("Botduell Diamonds use their own game-event reasons, not player transfers", async () => {
  const events = (p) => t.db.prepare("SELECT type, diamonds FROM game_events WHERE user_id = ? AND type LIKE 'botduell%'").all(p.userId);
  const won = await botStarted();
  await playAll(won, [2, 3, 4, 5, 1]);
  assert.deepEqual(events(alice), [{ type: "botduell_created", diamonds: 2 }]);
  const lost = await botStarted();
  await playAll(lost, [5, 4, 3, 2, 1]);
  assert.deepEqual(events(alice), [{ type: "botduell_created", diamonds: 2 }, { type: "botduell_kept", diamonds: 10 }]);
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM game_events WHERE type IN ('duell_diamonds', 'trade_diamonds')").get().n, 0);
});

test("Botduells stay out of the Duelligan", async () => {
  fund(alice, 500);
  for (let i = 0; i < 3; i++) {
    const id = await botStarted();
    await playAll(id, [2, 3, 4, 5, 1]);
    t.db.prepare("UPDATE duells SET finished_at = ? WHERE id = ?").run(new Date(clock.now()).toISOString(), id);
  }
  const { body } = await t.request("GET", "/api/duell/duelligan", { cookie: alice.cookie });
  assert.equal(body.you.duells, 0);
  assert.deepEqual(body.top, []);
});

test("Botduells are marked as bot Duells and are not mistaken for an open challenge", async () => {
  const id = await botStarted();
  assert.equal(t.db.prepare("SELECT is_bot FROM duells WHERE id = ?").get(id).is_bot, 1);
  const item = (await overview(alice)).inProgress[0];
  assert.equal(item.bot, true);
  assert.equal(item.opponent.username, "Peppe");
  assert.equal((await overview(bob)).inProgress.length, 0);
});

test("the admin Diamond flow shows Botduell wins as earned and losses as spent", async () => {
  const won = await botStarted();
  await playAll(won, [2, 3, 4, 5, 1]);
  const lost = await botStarted();
  await playAll(lost, [5, 4, 3, 2, 1]);
  const f = (await t.request("GET", "/api/admin/diamond-flow?days=7", { cookie: await t.adminCookie() })).body;
  assert.equal(f.totals.sources.botduellPayouts, 2);
  assert.equal(f.totals.sinks.botduellKept, 10);
  assert.equal(f.totals.earned, 2);
  assert.equal(f.totals.spent, 10);
});
