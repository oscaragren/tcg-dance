import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeClock, startTestApp } from "./harness.mjs";

let t, alice, bob, carol;
beforeEach(async () => {
  t = await startTestApp({ lineups: true, clock: fakeClock("2026-03-10T12:00:00+01:00") });
  alice = await t.registerPlayer();
  bob = await t.registerPlayer();
  carol = await t.registerPlayer();
});
afterEach(() => t.close());

const star = (who, target) => t.request("PUT", `/api/favoriter/${target.userId}`, { cookie: who.cookie });
const unstar = (who, target) => t.request("DELETE", `/api/favoriter/${target.userId}`, { cookie: who.cookie });
const list = async (who) => (await t.request("GET", "/api/favoriter", { cookie: who.cookie })).body;
const profile = async (who, target) => (await t.request("GET", `/api/users/${target.userId}/profile`, { cookie: who.cookie })).body;

test("starring a player adds them to my Favoriter and the profile shows it", async () => {
  assert.equal((await profile(alice, bob)).isFavorit, false);
  assert.equal((await star(alice, bob)).status, 200);
  assert.equal((await profile(alice, bob)).isFavorit, true);
  assert.deepEqual((await list(alice)).favoriter.map((f) => f.id), [bob.userId]);
  assert.equal((await list(alice)).favoriter[0].username, bob.username);
});

test("starring twice is harmless and unstarring removes the Favorit", async () => {
  await star(alice, bob);
  await star(alice, bob);
  assert.equal((await list(alice)).favoriter.length, 1);
  assert.equal((await unstar(alice, bob)).status, 200);
  assert.deepEqual((await list(alice)).favoriter, []);
  assert.equal((await profile(alice, bob)).isFavorit, false);
  assert.equal((await unstar(alice, bob)).status, 200);
});

test("a player can't favorite themselves or someone who doesn't exist", async () => {
  assert.equal((await star(alice, alice)).status, 400);
  assert.equal((await star(alice, { userId: "nobody" })).status, 404);
  assert.deepEqual((await list(alice)).favoriter, []);
});

test("Favoriter are private: the favorited player sees nothing and isn't notified", async () => {
  await star(alice, bob);
  assert.deepEqual((await list(bob)).favoriter, []);
  assert.equal((await profile(bob, alice)).isFavorit, false);
  assert.equal(JSON.stringify(await profile(carol, bob)).includes(alice.userId), false);
  const bobProfile = await profile(bob, bob);
  assert.equal(bobProfile.isFavorit, false);
  assert.equal(JSON.stringify(bobProfile).includes(alice.userId), false);
  const stateBefore = JSON.stringify((await t.request("GET", "/api/game/state", { cookie: bob.cookie })).body);
  assert.equal(stateBefore.includes(alice.userId), false);
  const incoming = await t.request("GET", "/api/duell", { cookie: bob.cookie });
  assert.equal(JSON.stringify(incoming.body).includes(alice.userId), false);
});

test("the Utmaning picker shows Favoriter first, both listed and in search results", async () => {
  // Usernames are p1..p10; "p1" matches p1 (self, excluded) and p10.. so add enough players.
  const others = [];
  for (let i = 0; i < 8; i++) others.push(await t.registerPlayer()); // p4..p11
  const favorite = others[others.length - 1]; // p11, alphabetically after p10 and p1x peers
  await star(alice, favorite);
  const search = (await t.request("GET", "/api/users/search?q=p1", { cookie: alice.cookie })).body;
  assert.deepEqual(search.map((u) => u.username), ["p11", "p10"]);
  assert.deepEqual(search.map((u) => u.isFavorit), [true, false]);
});
