import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, TEST_CATALOG, fakeClock, seededRandom } from "./harness.mjs";
import { loadGameCatalog } from "../gameCatalog.mjs";
import { julkalenderProblems } from "../julkalender.mjs";

let t;
afterEach(() => t?.close());

// Lucka 1: Diamonds, 2: gold Chest, 3: Pack, 24: the Julkort, the rest Diamonds.
function luckor() {
  const list = [];
  for (let day = 1; day <= 24; day++) list.push({ day, reward: { type: "diamonds", amount: 10 * day } });
  list[1].reward = { type: "chest", chestType: "gold" };
  list[2].reward = { type: "pack", collectionId: "jul" };
  list[23].reward = { type: "julkort", cardId: "jul-kort", missedDiamonds: 250 };
  return list;
}

const CATALOG = {
  ...TEST_CATALOG,
  cards: [
    ...TEST_CATALOG.cards,
    { id: "j1", collectionId: "jul", rarity: "common", name: "J1" },
    { id: "j2", collectionId: "jul", rarity: "rare", name: "J2" },
    { id: "jul-kort", collectionId: "jul", rarity: "julkort", name: "Julkortet" },
  ],
  collections: [
    ...TEST_CATALOG.collections,
    { id: "jul", label: "Jul", pack: { label: "Julpack", cardCount: 2, price: 100 } },
  ],
  julkalender: { year: 2026, collectionId: "jul", luckor: luckor() },
};

const DEC = (day, time = "10:00") => `2026-12-${String(day).padStart(2, "0")}T${time}:00+01:00`;

async function setup(at = DEC(1), opts = {}) {
  t = await startTestApp({ clock: fakeClock(at), catalog: CATALOG, ...opts });
  return t.registerPlayer();
}
const cal = async (p) => (await t.request("GET", "/api/game/julkalender", { cookie: p.cookie })).body;
const open = (p, day) => t.request("POST", `/api/game/julkalender/${day}/open`, { cookie: p.cookie });
const claim = (p, day) => t.request("POST", `/api/game/julkalender/2026/${day}/claim`, { cookie: p.cookie });
const diamonds = async (p) => (await t.request("GET", "/api/game/state", { cookie: p.cookie })).body.diamonds;
// Marks Luckor 1–23 as opened, as if the player had opened one every day.
function openedEveryEarlierLucka(p, except = []) {
  const insert = t.db.prepare(
    "INSERT INTO lucka_opens (year, day, user_id, reward, opened_at, claimed_at) VALUES (2026, ?, ?, '{\"type\":\"diamonds\",\"amount\":1}', ?, ?)",
  );
  for (let day = 1; day < 24; day++) if (!except.includes(day)) insert.run(day, p.userId, DEC(day), DEC(day));
}
const owned = async (p) => (await t.request("GET", "/api/game/state", { cookie: p.cookie })).body.ownedCardIds;

test("the calendar is hidden before 30 November, a shut sneak peek on the 30th, and open from 1 December", async () => {
  const p = await setup("2026-11-29T23:30:00+01:00");
  assert.equal((await cal(p)).visible, false);
  t.clock.set("2026-11-30T00:00:00+01:00");
  const peek = await cal(p);
  assert.equal(peek.visible, true);
  assert.equal(peek.preview, true);
  assert.equal(peek.todayUnopened, false);
  assert.ok(peek.luckor.every((l) => l.status === "locked" && l.reward === undefined));
  assert.equal((await open(p, 1)).status, 400);
  t.clock.set("2026-12-01T00:00:00+01:00");
  const c = await cal(p);
  assert.equal(c.visible, true);
  assert.equal(c.preview, false);
  assert.equal(c.today, 1);
  assert.equal(c.todayUnopened, true);
  assert.deepEqual(c.luckor.slice(0, 3).map((l) => l.status), ["today", "locked", "locked"]);
});

test("Luckor stay hidden until opened: nothing reveals what is behind them", async () => {
  const p = await setup(DEC(1));
  for (const l of (await cal(p)).luckor) assert.equal(l.reward, undefined);
});

test("a Diamonds Lucka pays on opening, once", async () => {
  const p = await setup(DEC(1));
  const before = await diamonds(p);
  const res = await open(p, 1);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.lucka.reward, { type: "diamonds", amount: 10 });
  assert.equal(res.body.lucka.claimed, true);
  assert.equal(await diamonds(p), before + 10);
  assert.equal((await open(p, 1)).status, 409);
  assert.equal(await diamonds(p), before + 10);
  assert.equal((await cal(p)).todayUnopened, false);
});

test("only today's Lucka opens: a missed one is gone, a future one is shut", async () => {
  const p = await setup(DEC(3));
  assert.equal((await open(p, 2)).status, 400);
  assert.equal((await open(p, 4)).status, 400);
  const c = await cal(p);
  assert.deepEqual(c.luckor.slice(0, 4).map((l) => l.status), ["missed", "missed", "today", "locked"]);
  // skipping a day does not stop later Luckor
  t.clock.set(DEC(5));
  assert.equal((await open(p, 5)).status, 200);
});

test("the day turns at midnight Swedish time", async () => {
  const p = await setup("2026-12-01T23:59:00+01:00");
  assert.equal((await cal(p)).today, 1);
  t.clock.set("2026-12-02T00:00:00+01:00");
  assert.equal((await cal(p)).today, 2);
  assert.equal((await open(p, 1)).status, 400);
});

test("a Chest Lucka opens with no wait, takes no Chest slot, and pays without the Event multiplier", async () => {
  const event = { id: "x", label: "X", startsAt: DEC(1, "00:00"), endsAt: DEC(3, "00:00"), chestMultiplier: 10 };
  const p = await setup(DEC(2), { random: seededRandom([0.99]), catalog: { ...CATALOG, events: [event] } });
  const res = await open(p, 2);
  assert.equal(res.status, 200);
  assert.equal(res.body.lucka.reward.type, "chest");
  assert.equal(res.body.lucka.claimed, false);
  const chests = (await t.request("GET", "/api/game/chests", { cookie: p.cookie })).body.chests;
  assert.equal(chests.length, 0);
  const before = await diamonds(p);
  const c = await claim(p, 2);
  assert.equal(c.status, 200);
  assert.ok(c.body.diamondsAwarded >= 50 && c.body.diamondsAwarded <= 100);
  assert.equal(await diamonds(p), before + c.body.diamondsAwarded);
  assert.equal((await claim(p, 2)).status, 409);
});

test("an unopened Chest or Pack from a Lucka can be opened after its day, even after December", async () => {
  const p = await setup(DEC(3));
  assert.equal((await open(p, 3)).status, 200);
  t.clock.set("2027-01-10T12:00:00+01:00");
  const c = await cal(p);
  assert.equal(c.visible, true);
  assert.equal(c.pending.length, 1);
  const res = await claim(p, 3);
  assert.equal(res.status, 200);
  assert.equal(res.body.cards.length, 2);
  assert.equal((await cal(p)).visible, false);
});

test("a Pack Lucka draws from the Collection's Card pool and counts towards Weekly goals", async () => {
  const p = await setup(DEC(3));
  await open(p, 3);
  const res = await claim(p, 3);
  assert.ok(res.body.cards.every((c) => c.collectionId === "jul"));
  const goals = (await t.request("GET", "/api/game/weekly-goals", { cookie: p.cookie })).body.goals;
  assert.equal(goals.find((g) => g.id === "packs").progress, 1);
  const left = t.db.prepare("SELECT SUM(copies_remaining) n FROM card_pool WHERE collection_id = 'jul'").get().n;
  assert.equal(left, 10 + 5 - 2);
});

test("Lucka 24 gives a Julkort to everyone who opened every Lucka, and it sits outside the Card pool", async () => {
  t = await startTestApp({ clock: fakeClock(DEC(24)), catalog: CATALOG });
  const players = [await t.registerPlayer(), await t.registerPlayer(), await t.registerPlayer()];
  for (const p of players) {
    openedEveryEarlierLucka(p);
    assert.equal((await cal(p)).julkortInReach, true);
    const res = await open(p, 24);
    assert.equal(res.status, 200);
    assert.equal(res.body.lucka.reward.card.id, "jul-kort");
    assert.ok((await owned(p)).includes("jul-kort"));
  }
  assert.equal(t.db.prepare("SELECT COUNT(*) n FROM card_pool WHERE card_id = 'jul-kort'").get().n, 0);
});

test("the Julkort can't be traded or Upgraded and counts towards no progress", async () => {
  t = await startTestApp({ clock: fakeClock(DEC(24)), catalog: CATALOG });
  const a = await t.registerPlayer();
  const b = await t.registerPlayer();
  openedEveryEarlierLucka(a);
  openedEveryEarlierLucka(b);
  await open(a, 24);
  await open(b, 24);
  t.db.prepare("INSERT INTO owned_cards (user_id, card_id) VALUES (?, 'jul-kort')").run(a.userId); // a Duplicate
  const trade = await t.request("POST", "/api/trade", {
    cookie: a.cookie, body: { receiverUserId: b.userId, offeredCardIds: ["jul-kort"], requestedDiamonds: 1 },
  });
  assert.equal(trade.status, 400);
  const forTrade = (await t.request("GET", `/api/users/${a.userId}/cards-for-trade`, { cookie: b.cookie })).body;
  assert.equal(JSON.stringify(forTrade).includes("jul-kort"), false);
  const up = await t.request("POST", "/api/game/upgrade", { cookie: a.cookie, body: { cardIds: ["jul-kort", "jul-kort"] } });
  assert.equal(up.status, 400);
  const board = (await t.request("GET", "/api/leaderboard", { cookie: a.cookie })).body;
  assert.equal(board.find((e) => e.userId === a.userId).points, 0);
  const progress = (await t.request("GET", "/api/game/collection-progress", { cookie: a.cookie })).body;
  assert.equal(JSON.stringify(progress).includes("julkort"), false);
});

test("a player who missed a Lucka gets Diamonds from Lucka 24 instead of the Julkort", async () => {
  const p = await setup(DEC(24));
  openedEveryEarlierLucka(p, [17]);
  const c = await cal(p);
  assert.equal(c.julkortInReach, false);
  assert.equal(c.missedJulkortDiamonds, 250);
  const before = await diamonds(p);
  const res = await open(p, 24);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.lucka.reward, { type: "diamonds", amount: 250, missedJulkort: true });
  assert.equal(await diamonds(p), before + 250);
  assert.equal((await owned(p)).includes("jul-kort"), false);
  assert.equal((await open(p, 24)).status, 409);
});

test("the Julkort stays in reach until a Lucka is missed", async () => {
  const p = await setup(DEC(1));
  assert.equal((await cal(p)).julkortInReach, true);
  await open(p, 1);
  t.clock.set(DEC(3));
  assert.equal((await cal(p)).julkortInReach, false);
});

test("the calendar is hidden from 25 December unless something is left to open", async () => {
  const p = await setup(DEC(24));
  await open(p, 24);
  t.clock.set(DEC(25));
  assert.equal((await cal(p)).visible, false);
});

test("Lucka payouts are logged for the Diamond flow and the admin view", async () => {
  const p = await setup(DEC(1));
  await open(p, 1);
  t.clock.set(DEC(2));
  await open(p, 2);
  await claim(p, 2);
  t.clock.set(DEC(3));
  await open(p, 3);
  const admin = await t.adminCookie();
  const res = (await t.request("GET", "/api/admin/julkalender", { cookie: admin })).body;
  assert.equal(res.year, 2026);
  assert.deepEqual(res.problems, []);
  assert.equal(res.luckor[0].opened, 1);
  assert.equal(res.luckor[0].diamonds, 10);
  assert.equal(res.luckor[1].claimed, 1);
  assert.ok(res.luckor[1].diamonds >= 50);
  assert.equal(res.luckor[2].opened, 1);
  assert.equal(res.luckor[2].claimed, 0);
  assert.equal(res.luckor[3].opened, 0);
  const flow = (await t.request("GET", "/api/admin/diamond-flow", { cookie: admin })).body;
  assert.equal(flow.totals.sources.julkalender, 10 + res.luckor[1].diamonds);
});

test("a missing Julkort or Collection is reported as a problem", () => {
  const problems = julkalenderProblems(
    { year: 2026, collectionId: "nope", luckor: luckor() },
    { cardById: new Map(), collectionsMap: new Map() },
  );
  assert.ok(problems.some((p) => p.includes("nope")));
  assert.ok(problems.some((p) => p.includes("jul-kort")));
});

// Fails until the Christmas Collection (with its Julkort) is in game-content.json:
// that is the signal to add it before 1 December.
test("the real game-content.json Julkalender is ready", async () => {
  const catalog = await loadGameCatalog();
  const cardById = new Map(catalog.cards.map((c) => [c.id, c]));
  const collectionsMap = new Map(catalog.collections.map((c) => [c.id, c]));
  assert.ok(catalog.julkalender, "game-content.json has no julkalender");
  assert.deepEqual(julkalenderProblems(catalog.julkalender, { cardById, collectionsMap }), []);
});
