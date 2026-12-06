import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, seededRandom, startTestApp, TEST_CATALOG } from "./harness.mjs";

const WIN = [[2, 1], [3, 2], [4, 3], [5, 4], [1, 5]];
// Sunday 22:00 CET ends the week that contains Tuesday 2026-03-10.
const WEEK_END = "2026-03-15T22:00:00+01:00";

let t, players;
async function setup(catalog = TEST_CATALOG, count = 14) {
  t = await startTestApp({ lineups: true, clock: fakeClock("2026-03-10T12:00:00+01:00"), random: seededRandom([0.99]), catalog });
  players = [];
  for (let i = 0; i < count; i++) {
    const p = await t.registerPlayer();
    t.db.prepare("UPDATE player_state SET diamonds = 100000 WHERE user_id = ?").run(p.userId);
    t.db.prepare("UPDATE starter_state SET free_pack = 0, checklist = 0 WHERE user_id = ?").run(p.userId);
    players.push(p);
  }
}
beforeEach(() => setup());
afterEach(() => t.close());

const api = (p, method, path, body) => t.request(method, path, { cookie: p.cookie, body });
const balance = (p) => t.db.prepare("SELECT diamonds FROM player_state WHERE user_id = ?").get(p.userId).diamonds;
const waiting = async (p) => (await api(p, "GET", "/api/game/waiting")).body.items;
const prizes = async (p) => (await waiting(p)).filter((i) => i.type === "duelligan_prize");
const owned = (p) => t.db.prepare("SELECT COUNT(*) AS n FROM owned_cards WHERE user_id = ?").get(p.userId).n;

async function duell(a, b, insats) {
  const { body } = await api(a, "POST", "/api/duell/challenges", { opponentUserId: b.userId, insats });
  await api(b, "POST", `/api/duell/challenges/${body.duellId}/accept`);
  for (const [x, y] of WIN) {
    await api(a, "POST", `/api/duell/${body.duellId}/play`, { spelkort: x });
    await api(b, "POST", `/api/duell/${body.duellId}/play`, { spelkort: y });
  }
}
/** `winner` beats `loser` three times: a qualifier with +3*insats against -3*insats. */
async function threeWins(winner, loser, insats) { for (let i = 0; i < 3; i++) await duell(winner, loser, insats); }
/** Players 0,1,2 take ranks 1,2,3 (net +60, +30, +15) against the sink player. */
async function podium(sink) {
  await threeWins(players[0], sink, 20); await threeWins(players[1], sink, 10); await threeWins(players[2], sink, 5);
}
const endWeek = () => t.clock.set(WEEK_END);

test("nothing is paid before the week ends", async () => {
  await podium(players[3]);
  assert.deepEqual(await prizes(players[0]), []);
});

test("first place gets 300 Diamonds, a gold Chest and 3 Packs in Väntar på dig", async () => {
  await podium(players[3]);
  endWeek();
  const [item] = await prizes(players[0]);
  assert.equal(item.prize.rank, 1);
  assert.deepEqual(
    [item.prize.diamonds, item.prize.chestType, item.prize.packsTotal, item.prize.packsLeft],
    [300, "gold", 3, 3],
  );
  const second = (await prizes(players[1]))[0].prize;
  assert.deepEqual([second.rank, second.diamonds, second.chestType, second.packsTotal], [2, 200, "silver", 2]);
  const third = (await prizes(players[2]))[0].prize;
  assert.deepEqual([third.rank, third.diamonds, third.chestType, third.packsTotal], [3, 150, "bronze", 1]);
});

test("4th to 10th get 75 Diamonds only; 11th and unranked get nothing", async () => {
  // 12 qualified players: p1..p12 with distinct nets against sink p13.
  for (let i = 0; i < 12; i++) await threeWins(players[i], players[12], 5 * (12 - i));
  endWeek();
  const fourth = (await prizes(players[3]))[0].prize;
  assert.deepEqual([fourth.rank, fourth.diamonds, fourth.chestType, fourth.packsTotal], [4, 75, null, 0]);
  assert.equal((await prizes(players[9]))[0].prize.rank, 10);
  assert.deepEqual(await prizes(players[10]), []);
  assert.deepEqual(await prizes(players[13]), []);
});

test("every player tied at a prize rank gets that rank's prize, including ties at 10th", async () => {
  for (let i = 0; i < 9; i++) await threeWins(players[i], players[12], 5 * (14 - i));
  await threeWins(players[9], players[12], 5); await threeWins(players[10], players[12], 5); // tied 10th
  endWeek();
  assert.equal((await prizes(players[9]))[0].prize.rank, 10);
  assert.equal((await prizes(players[10]))[0].prize.rank, 10);
  const top = (await api(players[0], "GET", "/api/duell/duelligan")).body.lastWeek.top;
  assert.equal(top.length, 11);
});

test("collecting credits the Diamonds, opens the Chest at once, and leaves the Packs waiting", async () => {
  await podium(players[3]);
  endWeek();
  const p = players[1]; // silver Chest, 2 Packs
  const before = balance(p);
  const { body, status } = await api(p, "POST", `/api/duell/prizes/${(await prizes(p))[0].id}/collect`);
  assert.equal(status, 200);
  assert.equal(balance(p), before + 200 + body.chest.diamonds);
  assert.ok(body.chest.diamonds >= 30 && body.chest.diamonds <= 50);
  const [left] = await prizes(p);
  assert.equal(left.prize.collected, true);
  assert.equal(left.prize.packsLeft, 2);
  // Collecting twice does not pay twice.
  assert.equal((await api(p, "POST", `/api/duell/prizes/${left.id}/collect`)).status, 409);
});

test("a Diamonds-only prize leaves Väntar på dig once collected", async () => {
  for (let i = 0; i < 4; i++) await threeWins(players[i], players[12], 5 * (12 - i));
  endWeek();
  const p = players[3];
  const before = balance(p);
  const [item] = await prizes(p);
  assert.equal((await api(p, "POST", `/api/duell/prizes/${item.id}/collect`)).status, 200);
  assert.equal(balance(p), before + 75);
  assert.deepEqual(await prizes(p), []);
});

test("each Pack is opened in turn from a chosen Collection; the item stays until all are opened", async () => {
  await podium(players[3]);
  endWeek();
  const p = players[2]; // bronze, 1 Pack
  const [item] = await prizes(p);
  const path = `/api/duell/prizes/${item.id}`;
  assert.equal((await api(p, "POST", `${path}/packs`, { collectionId: "test" })).status, 409); // not collected yet
  await api(p, "POST", `${path}/collect`);
  const cardsBefore = owned(p);
  const res = await api(p, "POST", `${path}/packs`, { collectionId: "test" });
  assert.equal(res.status, 200);
  assert.equal(res.body.cards.length, 2);
  assert.equal(owned(p), cardsBefore + 2);
  assert.deepEqual(await prizes(p), []);
  assert.equal((await api(p, "POST", `${path}/packs`, { collectionId: "test" })).status, 409);
});

test("the prize never expires while Packs remain", async () => {
  await podium(players[3]);
  endWeek();
  const p = players[0];
  await api(p, "POST", `/api/duell/prizes/${(await prizes(p))[0].id}/collect`);
  t.clock.advance(120 * 86400_000);
  assert.equal((await prizes(p))[0].prize.packsLeft, 3);
});

test("the picker only offers Collections whose Pack is on sale", async () => {
  await t.close();
  const catalog = {
    ...TEST_CATALOG,
    cards: [...TEST_CATALOG.cards, { id: "f1", collectionId: "future", rarity: "common", name: "F1" }],
    collections: [
      ...TEST_CATALOG.collections,
      { id: "future", label: "Future", pack: { label: "F", cardCount: 1, price: 100, releaseAt: "2030-01-01T00:00:00Z" } },
    ],
  };
  await setup(catalog);
  await podium(players[3]);
  endWeek();
  const p = players[2];
  const [item] = await prizes(p);
  await api(p, "POST", `/api/duell/prizes/${item.id}/collect`);
  assert.deepEqual(item.prize.collectionIds ?? (await prizes(p))[0].prize.collectionIds, ["test"]);
  assert.equal((await api(p, "POST", `/api/duell/prizes/${item.id}/packs`, { collectionId: "future" })).status, 400);
  assert.equal((await api(p, "POST", `/api/duell/prizes/${item.id}/packs`, { collectionId: "test" })).status, 200);
});

test("payout is idempotent: a second look or the sweep does not pay twice", async () => {
  await podium(players[3]);
  endWeek();
  await prizes(players[0]);
  t.sweep(); t.sweep();
  await prizes(players[1]);
  assert.equal((await prizes(players[0])).length, 1);
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM duelligan_prizes").get().n, 4); // the sink qualifies too
});

test("the background sweep pays players who never return", async () => {
  await podium(players[3]);
  endWeek();
  t.sweep();
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM duelligan_prizes").get().n, 4); // the sink qualifies too
});

test("Duells finishing after Sunday 22:00 count in the next week", async () => {
  await podium(players[3]);
  endWeek();
  await threeWins(players[5], players[6], 100); // after 22:00: next week
  const pr = await prizes(players[5]);
  assert.deepEqual(pr, []);
  assert.deepEqual((await prizes(players[0])).map((i) => i.prize.rank), [1]);
  const s = (await api(players[5], "GET", "/api/duell/duelligan")).body;
  assert.equal(s.top[0].username, "p6");
  assert.deepEqual(s.lastWeek.top.map((r) => r.username), ["p1", "p2", "p3", "p4"]);
});

test("Maintenance at week end: prizes use the 22:00 standings and are paid when the game reopens", async () => {
  await podium(players[3]);
  const admin = await t.adminCookie();
  await t.request("PUT", "/api/admin/maintenance", { cookie: admin, body: { on: true } });
  endWeek();
  t.clock.advance(3 * 86400_000);
  t.sweep();
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM duelligan_prizes").get().n, 0);
  await t.request("PUT", "/api/admin/maintenance", { cookie: admin, body: { on: false } });
  const [item] = await prizes(players[0]);
  assert.equal(item.prize.rank, 1);
});

test("a ban after payout does not remove a prize already waiting; a ban before 22:00 excludes", async () => {
  await podium(players[3]);
  t.db.prepare("UPDATE users SET banned_until = ? WHERE id = ?")
    .run(new Date(Date.parse(WEEK_END) + 30 * 86400_000).toISOString(), players[2].userId);
  endWeek();
  // p3 was banned while the week ended: no prize; p1 is paid then banned afterwards: keeps it.
  assert.deepEqual(await prizes(players[2]), []);
  await prizes(players[0]);
  t.db.prepare("UPDATE users SET banned_until = ? WHERE id = ?")
    .run(new Date(t.clock.now() + 86400_000).toISOString(), players[0].userId);
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM duelligan_prizes WHERE user_id = ?").get(players[0].userId).n, 1);
});

test("last week's final top 10 is returned by the API", async () => {
  await podium(players[3]);
  assert.equal((await api(players[0], "GET", "/api/duell/duelligan")).body.lastWeek, null);
  endWeek();
  const { lastWeek } = (await api(players[4], "GET", "/api/duell/duelligan")).body;
  assert.deepEqual(lastWeek.top.map((r) => [r.rank, r.username, r.net]), [[1, "p1", 60], [2, "p2", 30], [3, "p3", 15], [4, "p4", -105]]);
  assert.equal(lastWeek.endedAt, "2026-03-15T21:00:00.000Z");
});
