import { createApp } from "../app.mjs";
import { openDatabase } from "../db.mjs";

/** A clock the test can set and advance. `at` is anything Date.parse accepts. */
export function fakeClock(at = "2026-03-10T12:00:00+01:00") {
  let t = Date.parse(at);
  return {
    now: () => t,
    set(next) { t = Date.parse(next); },
    advance(ms) { t += ms; },
  };
}

/** A deterministic random source returning the given values in order, then cycling. */
export function seededRandom(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

/** A mailer that records instead of sending. */
export function fakeMailer() {
  const sent = [];
  const topUps = [];
  return {
    sent, topUps,
    async sendPasswordResetEmail(to, url) { sent.push({ to, url }); },
    async sendTopUpPendingEmail(to, info) { topUps.push({ to, ...info }); },
  };
}

// A tiny catalog so tests don't depend on game-content.json (whose events and
// release dates change over time). Cards sort by id, which fixes draw order.
export const TEST_CATALOG = {
  cards: [
    { id: "c1", collectionId: "test", rarity: "common", name: "C1" },
    { id: "c2", collectionId: "test", rarity: "common", name: "C2" },
    { id: "r1", collectionId: "test", rarity: "rare", name: "R1" },
    { id: "l1", collectionId: "test", rarity: "legendary", name: "L1" },
  ],
  collections: [
    { id: "test", label: "Test", pack: { label: "Test pack", cardCount: 2, price: 100 } },
  ],
  dailyDiamonds: 150,
  copiesPerRarity: { common: 10, rare: 5, epic: 2, legendary: 1, special: 1 },
  events: [],
  chestPayouts: {
    current: "v2",
    tables: {
      v1: { bronze: { min: 15, max: 30, step: 5 }, silver: { min: 50, max: 100, step: 5 }, gold: { min: 100, max: 250, step: 5 } },
      v2: { bronze: { min: 10, max: 20, step: 5 }, silver: { min: 30, max: 50, step: 5 }, gold: { min: 50, max: 100, step: 5 } },
    },
  },
  weeklyGoals: [
    { id: "packs", kind: "packsOpened", title: "Öppna 5 Packs", target: 5, reward: 100 },
    { id: "new-cards", kind: "newCards", title: "Få 3 nya kort", target: 3, reward: 100 },
    { id: "trade", kind: "tradeCompleted", title: "Genomför 1 byte", target: 1, reward: 100 },
  ],
};

/**
 * Build the app against a fresh in-memory database and listen on a free port.
 * Returns helpers; call `close()` when done.
 */
export async function startTestApp({ clock = fakeClock(), random = seededRandom([0]), mailer = fakeMailer(), catalog = TEST_CATALOG, lineups = false } = {}) {
  const db = openDatabase(":memory:");
  const { app, runRelaunchMigration, sweep, holdPendingTrades, lineupBoot } = await createApp({
    db, clock, random, mailer, catalog,
    config: {
      jwtSecret: "test-secret",
      adminPassword: "admin-pw",
      adminEmail: "admin@example.com",
      corsOrigin: "http://localhost:5173",
      appUrl: "http://localhost:5173",
      isProduction: false,
      distPath: "/nonexistent",
    },
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(method, path, { body, cookie } = {}) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }

  let n = 0;
  /** Register a player and return their auth cookie. */
  async function registerPlayer() {
    n += 1;
    const res = await request("POST", "/api/auth/register", {
      body: { username: `p${n}`, email: `p${n}@example.com`, password: "Passw0rdX", firstName: "Test", lastName: "Player" },
    });
    if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    // `lineups: true` gives every player a complete Lineup without touching their Collection.
    if (lineups) {
      const put = db.prepare("INSERT INTO lineups (user_id, slot, card_id) VALUES (?, ?, ?)");
      for (let slot = 1; slot <= 5; slot++) put.run(res.body.user.id, slot, `test-card-${slot}`);
    }
    return { cookie, userId: res.body.user.id, username: `p${n}` };
  }

  /** Log in as admin and return the cookie. */
  async function adminCookie() {
    const res = await request("POST", "/api/admin/login", { body: { password: "admin-pw" } });
    return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  }

  return {
    db, clock, mailer, adminCookie, lineupBoot, runRelaunchMigration, sweep, holdPendingTrades, baseUrl, request, registerPlayer,
    close: () => new Promise((resolve) => { server.close(() => { db.close(); resolve(); }); }),
  };
}
