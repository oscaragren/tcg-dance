import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp } from "./harness.mjs";

// Poängkort come in order 1..5. [2,3,4,5,1] against [1,2,3,4,5]: the challenger wins.
const WIN = [[2, 1], [3, 2], [4, 3], [5, 4], [1, 5]];
const HOUR = 3_600_000;

let t, admin, players;
beforeEach(async () => {
  t = await startTestApp({ lineups: true, clock: fakeClock("2026-03-10T12:00:00+01:00"), random: seededRandom([0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99, 0, 0, 0, 0, 0]) /* Peppe draws four Cards first */ });
  admin = await t.adminCookie();
  players = [];
  for (let i = 0; i < 4; i++) {
    const p = await t.registerPlayer();
    t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
    players.push(p);
  }
});
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const adm = (method, path, body) => t.request(method, path, { cookie: admin, body });
async function duell(a, b, insats) {
  const { body } = await api(a, "POST", "/api/duell/challenges", { opponentUserId: b.userId, insats });
  await api(b, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  for (const [x, y] of WIN) {
    await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: x });
    await api(b, "POST", `/api/duell/${body.duellId}/play`, { spelkort: y });
  }
}
async function threeWins(a, b, insats) { for (let i = 0; i < 3; i++) await duell(a, b, insats); }
const full = async () => (await adm("GET", "/api/admin/duelligan")).body;
const standings = async (p) => (await api(p, "GET", "/api/duell/duelligan")).body;

test("Duelligan admin routes require admin", async () => {
  assert.equal((await t.request("GET", "/api/admin/duelligan")).status, 401);
  assert.equal((await t.request("POST", "/api/admin/duelligan/exclusions/x")).status, 401);
  assert.equal((await t.request("DELETE", "/api/admin/duelligan/exclusions/x")).status, 401);
});

test("admin sees the full standings, not just the top 10, with unqualified players too", async () => {
  const many = [];
  for (let i = 0; i < 12; i++) {
    const p = await t.registerPlayer();
    t.db.prepare("UPDATE player_state SET diamonds = 1000 WHERE user_id = ?").run(p.userId);
    many.push(p);
  }
  const [loser, ...winners] = many;
  for (let i = 0; i < 11; i++) {
    // Each winner beats the loser three times at a distinct Insats so all 12 are ranked.
    await threeWins(winners[i], loser, 5 + i);
  }
  const [x, y] = players;
  await duell(x, y, 10);
  const s = await full();
  assert.equal((await standings(x)).top.length, 10);
  assert.equal((await standings(x)).ranked.length, 12); // everyone with 3+ Duells stays visible
  const ranked = s.standings.filter((r) => r.rank !== null);
  assert.equal(ranked.length, 12);
  assert.equal(ranked[0].net, 45);
  const unq = s.standings.find((r) => r.username === x.username);
  assert.deepEqual([unq.rank, unq.duells, unq.net, unq.excluded], [null, 1, 10, false]);
  assert.equal(s.weekEndsAt, "2026-03-15T21:00:00.000Z");
});

test("the Par table lists only pairs with 3 or more finished Duells, with count and net Diamonds", async () => {
  const [a, b, c] = players;
  await duell(a, b, 10); await duell(b, a, 20); await duell(a, b, 30); // a wins 10, loses 20, wins 30: net +20 for a
  await duell(a, c, 10); await duell(a, c, 10); // only 2
  const { par } = await full();
  assert.equal(par.length, 1);
  assert.equal(par[0].duells, 3);
  const [first, second] = [par[0].a, par[0].b];
  assert.deepEqual([first.username, second.username].sort(), [a.username, b.username].sort());
  assert.equal(par[0].netToA, first.username === a.username ? 20 : -20);
});

test("the Par table counts only this week's Duells", async () => {
  const [a, b] = players;
  await duell(a, b, 10); await duell(a, b, 10);
  t.clock.set("2026-03-16T12:00:00+01:00"); // next week
  await duell(a, b, 10);
  assert.deepEqual((await full()).par, []);
});

test("excluding a player removes them from the prizes and moves those below up; un-excluding reverses it", async () => {
  const [a, b, c] = players;
  await threeWins(a, c, 20); await threeWins(b, c, 10);
  assert.deepEqual((await standings(c)).top.map((r) => [r.username, r.rank]), [["p1", 1], ["p2", 2], ["p3", 3]]);
  assert.equal((await adm("POST", `/api/admin/duelligan/exclusions/${a.userId}`)).status, 200);
  assert.deepEqual((await standings(c)).top.map((r) => [r.username, r.rank]), [["p2", 1], ["p3", 2]]);
  const row = (await full()).standings.find((r) => r.username === a.username);
  assert.deepEqual([row.rank, row.excluded, row.net], [null, true, 60]);
  assert.equal((await adm("DELETE", `/api/admin/duelligan/exclusions/${a.userId}`)).status, 200);
  assert.deepEqual((await standings(c)).top.map((r) => [r.username, r.rank]), [["p1", 1], ["p2", 2], ["p3", 3]]);
});

test("an excluded player gets no prize at payout, and exclusion leaves Diamonds already moved alone", async () => {
  const [a, b, c] = players;
  await threeWins(a, c, 20); await threeWins(b, c, 10);
  const before = (await api(a, "GET", "/api/game/state")).body.diamonds;
  await adm("POST", `/api/admin/duelligan/exclusions/${a.userId}`);
  assert.equal((await api(a, "GET", "/api/game/state")).body.diamonds, before);
  t.clock.set("2026-03-15T22:30:00+01:00");
  const waiting = async (p) => (await api(p, "GET", "/api/game/waiting")).body;
  const prize = (w) => JSON.stringify(w).includes("duelligan_prize");
  assert.equal(prize(await waiting(a)), false);
  assert.equal(prize(await waiting(b)), true);
});

test("exclusion doesn't act automatically: a player is only excluded when the admin says so", async () => {
  const [a, b] = players;
  await threeWins(a, b, 10);
  assert.equal((await full()).standings.every((r) => r.excluded === false), true);
});

test("excluding an unknown player is a 404", async () => {
  assert.equal((await adm("POST", "/api/admin/duelligan/exclusions/nobody")).status, 404);
});

test("the admin Duell list filters Botduells and player Duells", async () => {
  const [a, b] = players;
  await duell(a, b, 10);
  const bot = (await api(a, "POST", "/api/duell/botduell")).body.duellId;
  const open = (await api(a, "POST", "/api/duell/open", { insats: 30 })).body.duellId;
  const ids = async (q) => (await adm("GET", `/api/admin/duells${q}`)).body;
  const all = await ids("");
  assert.equal(all.duells.length, 2);
  const botOnly = await ids("?kind=bot");
  assert.deepEqual(botOnly.duells.map((d) => d.id), [bot]);
  assert.deepEqual(botOnly.challenges, []);
  const playerOnly = await ids("?kind=player");
  assert.equal(playerOnly.duells.length, 1);
  assert.equal(playerOnly.duells[0].bot, false);
  assert.deepEqual(playerOnly.challenges.map((c) => c.id), [open]);
});

test("the Diamond flow shows Botduell payouts minus Diamonds kept as its own line per day", async () => {
  const [a] = players;
  const botPlay = async (moves) => {
    const id = (await api(a, "POST", "/api/duell/botduell")).body.duellId;
    for (const m of moves) await api(a, "POST", `/api/duell/${id}/play`, { spelkort: m });
  };
  await botPlay([2, 3, 4, 5, 1]); // bot plays a..e: player wins, 5 created
  await botPlay([5, 4, 3, 2, 1]); // player loses, 10 destroyed
  const f = (await adm("GET", "/api/admin/diamond-flow?days=7")).body;
  const day = f.days.find((d) => d.date === "2026-03-10");
  assert.equal(day.botduellNet, -5);
  assert.equal(f.totals.botduellNet, -5);
});

test("an ended week that has not been paid out yet can still be excluded from, and un-excluded", async () => {
  const [a, b, c] = players;
  await threeWins(a, c, 20); await threeWins(b, c, 10);
  const week = "2026-03-08T21:00:00.000Z"; // the Duelligan week of 10 March
  await adm("PUT", "/api/admin/maintenance", { on: true }); // the payout waits for reopening
  t.clock.set("2026-03-15T22:30:00+01:00");
  assert.deepEqual((await full()).unpaidWeeks, [week]);
  const exclusion = (method) => adm(method, `/api/admin/duelligan/exclusions/${a.userId}?week=${encodeURIComponent(week)}`);
  assert.equal((await exclusion("POST")).status, 200);
  assert.equal((await exclusion("DELETE")).status, 200);
  assert.equal((await exclusion("POST")).status, 200);
  await adm("PUT", "/api/admin/maintenance", { on: false });
  t.sweep();
  const waiting = async (p) => JSON.stringify((await api(p, "GET", "/api/game/waiting")).body).includes("duelligan_prize");
  assert.equal(await waiting(a), false);
  assert.equal(await waiting(b), true);
  assert.equal((await exclusion("POST")).status, 409); // paid out now
});
