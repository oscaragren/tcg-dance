import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

let t, clock, admin, a, b;
beforeEach(async () => {
  clock = fakeClock("2026-03-10T12:00:00+01:00");
  t = await startTestApp({ lineups: true, clock, random: seededRandom([0]) });
  admin = await t.adminCookie();
  [a, b] = [await t.registerPlayer(), await t.registerPlayer()];
  for (const p of [a, b]) t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
});
afterEach(() => t.close());

const watch = async (days = 7) => (await t.request("GET", `/api/admin/botduells?days=${days}`, { cookie: admin })).body;

/** Plays one Botduell, taking `moveMs` per move. */
async function botduell(p, moveMs) {
  const { body } = await t.request("POST", "/api/duell/botduell", { cookie: p.cookie });
  for (const spelkort of [1, 2, 3, 4, 5]) {
    clock.advance(moveMs);
    const res = await t.request("POST", `/api/duell/${body.duellId}/play`, { cookie: p.cookie, body: { spelkort } });
    assert.equal(res.status, 200);
  }
}

test("the Botduell watch requires admin", async () => {
  assert.equal((await t.request("GET", "/api/admin/botduells")).status, 401);
  assert.equal((await t.request("GET", "/api/admin/botduells", { cookie: a.cookie })).status, 401);
});

test("moves faster than the game page allows are flagged and listed first; a normal pace is not", async () => {
  await botduell(b, 8_000);
  await botduell(a, 300);
  await botduell(a, 300);
  const { players } = await watch();
  assert.deepEqual(players.map((p) => p.username), [a.username, b.username]);
  const [fast, slow] = players;
  assert.deepEqual(fast.flags, ["too_fast"]);
  assert.equal(fast.duells, 2);
  assert.equal(fast.tooFastMoves, 8); // rounds 2-5 of both
  assert.equal(fast.medianMoveSeconds, 0.3);
  assert.equal(fast.busiestHour, 2);
  assert.deepEqual(slow.flags, []);
  assert.equal(slow.medianMoveSeconds, 8);
});

test("a script that waits is still caught by its even pace", async () => {
  for (let i = 0; i < 10; i++) await botduell(a, 4_000);
  const [p] = (await watch()).players;
  assert.deepEqual(p.flags, ["steady"]);
});

test("only Botduells finished within the period count", async () => {
  await botduell(a, 8_000);
  clock.advance(2 * 24 * 60 * 60 * 1000);
  assert.equal((await watch(1)).players.length, 0);
  assert.equal((await watch(7)).players.length, 1);
});
