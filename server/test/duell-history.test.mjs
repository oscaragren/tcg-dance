import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

const WIN = [[2, 1], [3, 2], [4, 3], [5, 4], [1, 5]];
const DRAW = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]];
const DAY = 24 * 60 * 60 * 1000;

let t, clock, a, b;
beforeEach(async () => {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ lineups: true, clock, random: seededRandom([0.99]) });
  a = await t.registerPlayer(); b = await t.registerPlayer();
  for (const p of [a, b]) t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
});
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const history = async (p) => (await api(p, "GET", "/api/duell")).body.history;
const record = async (viewer, of) => (await api(viewer, "GET", `/api/users/${of.userId}/profile`)).body.record;

async function duell(x, y, insats, moves = WIN) {
  const { body } = await api(x, "POST", "/api/duell/challenges", { opponentUserId: y.userId, insats });
  await api(y, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  for (const [m, n] of moves) {
    await api(x, "POST", `/api/duell/${body.duellId}/play`, { spelkort: m });
    await api(y, "POST", `/api/duell/${body.duellId}/play`, { spelkort: n });
  }
  return body.duellId;
}

test("history lists finished Duells with opponent, score and Diamonds won or lost", async () => {
  await duell(a, b, 10);
  const [h] = await history(a);
  assert.equal(h.opponent.username, "p2");
  assert.deepEqual(h.score, { you: 10, opponent: 5 });
  assert.deepEqual(h.result, { outcome: "won", diamonds: 10 });
  const [hb] = await history(b);
  assert.equal(hb.opponent.username, "p1");
  assert.deepEqual(hb.result, { outcome: "lost", diamonds: -10 });
});

test("history only covers the last 30 days; the record keeps everything", async () => {
  await duell(a, b, 10);
  clock.advance(29 * DAY);
  assert.equal((await history(a)).length, 1);
  clock.advance(2 * DAY);
  assert.equal((await history(a)).length, 0);
  assert.deepEqual(await record(b, a), { won: 1, drawn: 0, lost: 0 });
  assert.deepEqual(await record(a, b), { won: 0, drawn: 0, lost: 1 });
});

test("record counts wins, draws and forfeits (both sides)", async () => {
  await duell(a, b, 10);
  await duell(a, b, 10, DRAW);
  // b forfeits: a starts a Duell, nobody plays b's card after a has played.
  const { body } = await api(a, "POST", "/api/duell/challenges", { opponentUserId: b.userId, insats: 10 });
  await api(b, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: 1 });
  clock.advance(25 * 60 * 60 * 1000);
  assert.deepEqual(await record(a, a), { won: 2, drawn: 1, lost: 0 });
  assert.deepEqual(await record(a, b), { won: 0, drawn: 1, lost: 2 });
  assert.equal((await history(b))[0].result.outcome, "lost");
});

test("Botduells are in the history but not in the record", async () => {
  const { body } = await api(a, "POST", "/api/duell/botduell");
  for (let r = 0; r < 5; r++) {
    const v = (await api(a, "GET", `/api/duell/${body.duellId}`)).body;
    await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: v.yourHand.find((c) => !c.used).rank });
  }
  const h = await history(a);
  assert.equal(h.length, 1);
  assert.equal(h[0].bot, true);
  assert.deepEqual(await record(a, a), { won: 0, drawn: 0, lost: 0 });
});

test("Öppna utmaningar show each creator's record", async () => {
  await duell(a, b, 10);
  await api(a, "POST", "/api/duell/open", { insats: 10 });
  const { open } = (await api(b, "GET", "/api/duell/open")).body;
  assert.deepEqual(open[0].creator.record, { won: 1, drawn: 0, lost: 0 });
});
