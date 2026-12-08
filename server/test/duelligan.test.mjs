import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

// Poängkort come in order 1..5. [2,3,4,5,1] against [1,2,3,4,5]: the challenger wins.
const WIN = [[2, 1], [3, 2], [4, 3], [5, 4], [1, 5]];
const DRAW = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]];

let t, players;
async function setup(at = "2026-03-10T12:00:00+01:00") {
  t = await startTestApp({ lineups: true, clock: fakeClock(at), random: seededRandom([0.99]) });
  players = [];
  for (let i = 0; i < 5; i++) {
    const p = await t.registerPlayer();
    t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
    players.push(p);
  }
}
beforeEach(() => setup());
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const standings = async (p) => (await api(p, "GET", "/api/duell/duelligan")).body;

/** `a` challenges `b` at `insats`; plays `moves` (a's, b's) per round. Returns the Duell id. */
async function duell(a, b, insats, moves = WIN) {
  const { body } = await api(a, "POST", "/api/duell/challenges", { opponentUserId: b.userId, insats });
  await api(b, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  for (const [x, y] of moves) {
    await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: x });
    await api(b, "POST", `/api/duell/${body.duellId}/play`, { spelkort: y });
  }
  return body.duellId;
}
/** `a` beats `b` three times at the given Insats: a qualifies with +3*insats, b with -3*insats. */
async function threeWins(a, b, insats) { for (let i = 0; i < 3; i++) await duell(a, b, insats); }

test("net Diamonds are ranked, top 10 shown with the viewer's own row, and the week's end", async () => {
  const [a, b] = players;
  await threeWins(a, b, 10);
  const s = await standings(a);
  assert.deepEqual(s.top.map((r) => [r.username, r.rank, r.net, r.duells]), [["p1", 1, 30, 3], ["p2", 2, -30, 3]]);
  assert.deepEqual(s.you, { username: "p1", rank: 1, net: 30, duells: 3, qualified: true });
  // 2026-03-10 is a Tuesday: the week ends Sunday 15 March 22:00 CET (21:00Z).
  assert.equal(s.weekEndsAt, "2026-03-15T21:00:00.000Z");
});

test("a player with fewer than 3 Duells is not ranked but sees x/3 progress; others see nothing of them", async () => {
  const [a, b, c] = players;
  await threeWins(a, b, 10);
  await duell(c, a, 10);
  const s = await standings(c);
  assert.equal(s.top.some((r) => r.username === "p3"), false);
  assert.deepEqual(s.you, { username: "p3", rank: null, net: 10, duells: 1, qualified: false });
  assert.equal((await standings(a)).top.length, 2);
});

test("a player with a negative score is still ranked; a draw scores 0 but counts", async () => {
  const [a, b] = players;
  await duell(a, b, 10); await duell(a, b, 10, DRAW); await duell(b, a, 10, DRAW);
  const s = await standings(b);
  assert.deepEqual(s.top.map((r) => [r.username, r.net, r.duells]), [["p1", 10, 3], ["p2", -10, 3]]);
});

test("ties share a rank with a gap after (1, 1, 3)", async () => {
  const [a, b, c, d] = players;
  await threeWins(a, d, 10); await threeWins(b, d, 10); await threeWins(c, d, 5);
  const s = await standings(d);
  assert.deepEqual(s.top.map((r) => [r.username, r.rank]), [["p1", 1], ["p2", 1], ["p3", 3], ["p4", 4]]);
});

test("banned players are left out and those below move up", async () => {
  const [a, b, c] = players;
  await threeWins(a, c, 20); await threeWins(b, c, 10);
  t.db.prepare("UPDATE users SET banned_until = ? WHERE id = ?").run(new Date(t.clock.now() + 86400000).toISOString(), a.userId);
  const s = await standings(c);
  assert.deepEqual(s.top.map((r) => [r.username, r.rank]), [["p2", 1], ["p3", 2]]);
});

test("Botduells, cancelled Duells and unfinished Duells never count; forfeits do", async () => {
  const [a, b] = players;
  const ins = (id, status, result, opp, finished) => t.db.prepare(
    "INSERT INTO duells (id, challenger_user_id, opponent_user_id, insats, status, created_at, finished_at, result) VALUES (?, ?, ?, 10, ?, ?, ?, ?)",
  ).run(id, a.userId, opp, status, new Date(t.clock.now()).toISOString(), finished, result);
  const now = new Date(t.clock.now()).toISOString();
  ins("bot", "finished", "challenger", null, now);
  ins("canc", "cancelled", null, b.userId, now);
  ins("pend", "active", null, b.userId, null);
  ins("f1", "finished", "challenger", b.userId, now);
  ins("f2", "finished", "challenger", b.userId, now);
  ins("f3", "finished", "opponent", b.userId, now);
  const s = await standings(a);
  assert.deepEqual(s.you, { username: "p1", rank: 1, net: 10, duells: 3, qualified: true });
});

test("a Duell counts in the week it finishes; the week turns at Sunday 22:00 Swedish time", async () => {
  const [a, b] = players;
  t.clock.set("2026-03-15T21:59:00+01:00");
  await threeWins(a, b, 10);
  assert.equal((await standings(a)).you.duells, 3);
  t.clock.set("2026-03-15T22:00:00+01:00");
  const s = await standings(a);
  assert.equal(s.you.duells, 0);
  assert.equal(s.weekEndsAt, "2026-03-22T21:00:00.000Z");
});

test("the week boundary follows DST: 22:00 CEST in summer, and across the spring change", async () => {
  const [a, b] = players;
  t.clock.set("2026-03-30T12:00:00+02:00"); // Monday after the spring change (CEST)
  assert.equal((await standings(a)).weekEndsAt, "2026-04-05T20:00:00.000Z");
  t.clock.set("2026-03-26T12:00:00+01:00"); // Thursday before the change: week ends 22:00 CEST Sunday 29th
  assert.equal((await standings(a)).weekEndsAt, "2026-03-29T20:00:00.000Z");
  t.clock.set("2026-10-25T21:30:00+01:00"); // Sunday after autumn change, before 22:00 CET
  assert.equal((await standings(b)).weekEndsAt, "2026-10-25T21:00:00.000Z");
});

test("every player can see Duelligan, also with no Duells", async () => {
  const res = await api(players[4], "GET", "/api/duell/duelligan");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.top, []);
  assert.deepEqual(res.body.you, { username: "p5", rank: null, net: 0, duells: 0, qualified: false });
});

test("a forfeit settled late by the sweep is dated at the missed deadline, so it counts in the week it was missed", async () => {
  const [a, b] = players;
  t.clock.set("2026-03-14T21:00:00+01:00"); // Saturday: the round is due Sunday 21:00, an hour before the week turns
  const { body } = await api(a, "POST", "/api/duell/challenges", { opponentUserId: b.userId, insats: 10 });
  await api(b, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: 1 });
  t.clock.set("2026-03-15T22:30:00+01:00"); // new week; nobody touched the game since
  t.sweep();
  const row = t.db.prepare("SELECT status, result, finished_at FROM duells WHERE id = ?").get(body.duellId);
  assert.deepEqual([row.status, row.result], ["finished", "challenger"]);
  assert.equal(row.finished_at, "2026-03-15T20:00:00.000Z");
  assert.equal((await standings(a)).you.duells, 0); // not in the new week
});
