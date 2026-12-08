// Duelligan: the weekly ranking by net Diamonds from Duells against other
// players (GLOSSARY: Duelligan). Read-only over `duells`; a Duell counts in the
// week its `finished_at` falls in. The week runs Sunday 22:00 to the next
// Sunday 22:00 Swedish time.

export const QUALIFYING_DUELLS = 3;
export const TOP_SIZE = 10;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A forfeit is stored as a finished Duell, so "finished" is the only counted status.
const COUNTED_STATUSES = ["finished"];

const stockholm = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Stockholm", hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

/** Stockholm's offset from UTC at `instant`, in ms. */
function offsetAt(instant) {
  const p = Object.fromEntries(stockholm.formatToParts(new Date(instant)).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000;
}

/** The instant at which Stockholm's wall clock reads `wall` (a wall time written as if UTC). */
function fromWall(wall) {
  for (const hours of [1, 2]) {
    const instant = wall - hours * HOUR;
    if (offsetAt(instant) === hours * HOUR) return instant;
  }
  return wall - HOUR;
}

/** Start and end instants (ms) of the Duelligan week containing `now`. */
export function weekBounds(now) {
  const wall = new Date(now + offsetAt(now));
  const sinceSunday = (wall.getUTCDay() * 24 + wall.getUTCHours()) * HOUR + wall.getUTCMinutes() * 60_000
    + wall.getUTCSeconds() * 1000 + wall.getUTCMilliseconds();
  let startWall = wall.getTime() - sinceSunday + 22 * HOUR; // this Sunday 22:00
  if (startWall > wall.getTime()) startWall -= 7 * DAY;
  return { start: fromWall(startWall), end: fromWall(startWall + 7 * DAY) };
}

const PRIZES = [
  { rank: 1, diamonds: 300, chestType: "gold", packs: 3 },
  { rank: 2, diamonds: 200, chestType: "silver", packs: 2 },
  { rank: 3, diamonds: 150, chestType: "bronze", packs: 1 },
];
const DEFAULT_PRIZE = { diamonds: 75, chestType: null, packs: 0 };
const prizeFor = (rank) => PRIZES.find((p) => p.rank === rank) ?? DEFAULT_PRIZE;
const MAX_CATCH_UP_WEEKS = 4;

export class AdminError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export class PrizeError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * `grants` hands out what a prize contains (the app owns the Card pool):
 * openChest(userId, type) -> { diamonds, cards }, openPack(userId, collectionId) -> cards,
 * packCollectionIds() -> the Collections whose Pack is on sale now.
 */
export function createDuelligan({ db, clock, grants, newId = () => crypto.randomUUID() }) {
  const finishedInWeek = db.prepare(
    `SELECT challenger_user_id AS a, opponent_user_id AS b, insats, result FROM duells
     WHERE status IN (${COUNTED_STATUSES.map(() => "?").join(",")}) AND opponent_user_id IS NOT NULL AND is_bot = 0
       AND finished_at >= ? AND finished_at < ?`,
  );
  const users = db.prepare("SELECT id, username, banned_until FROM users");
  const excludedIn = db.prepare("SELECT user_id FROM duelligan_exclusions WHERE week_start = ?");

  /** Every player's tally for a week, ranked among the qualified; bans are judged at `asOf`. */
  function rankWeek({ start, end }, asOf) {
    const tally = new Map();
    const add = (id, net) => {
      const t = tally.get(id) ?? { net: 0, duells: 0 };
      t.net += net; t.duells += 1;
      tally.set(id, t);
    };
    for (const d of finishedInWeek.all(...COUNTED_STATUSES, new Date(start).toISOString(), new Date(end).toISOString())) {
      const sign = d.result === "challenger" ? 1 : d.result === "opponent" ? -1 : 0;
      add(d.a, sign * d.insats);
      add(d.b, -sign * d.insats);
    }
    const excluded = new Set(excludedIn.all(new Date(start).toISOString()).map((r) => r.user_id));
    const rows = [];
    const all = new Map();
    for (const u of users.all()) {
      const t = tally.get(u.id) ?? { net: 0, duells: 0 };
      const banned = Boolean(u.banned_until && Date.parse(u.banned_until) > asOf);
      const row = { userId: u.id, username: u.username, net: t.net, duells: t.duells, banned, excluded: excluded.has(u.id) };
      all.set(u.id, row);
      if (!banned && !row.excluded && t.duells >= QUALIFYING_DUELLS) rows.push(row);
    }
    rows.sort((x, y) => y.net - x.net || x.username.localeCompare(y.username, "sv"));
    rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].net === r.net ? rows[i - 1].rank : i + 1; });
    return { rows, all, winners: rows.filter((r) => r.rank <= TOP_SIZE) };
  }

  const strip = ({ userId, ...rest }) => rest;

  /** The top 10 (ties at 10th included), the viewer's own row, the week's end and what each placement wins. */
  function standings(viewerId) {
    const now = clock.now();
    const week = weekBounds(now);
    const { rows, all, winners } = rankWeek(week, now);
    const viewer = all.get(viewerId) ?? null;
    const mine = rows.find((r) => r.userId === viewerId);
    return {
      top: winners.map(strip),
      you: {
        username: viewer?.username, rank: mine?.rank ?? null, net: viewer?.net ?? 0, duells: viewer?.duells ?? 0,
        qualified: Boolean(mine),
      },
      weekEndsAt: new Date(week.end).toISOString(),
      lastWeek: lastWeek(week),
      prizes: [
        ...PRIZES.map(({ rank, ...prize }) => ({ from: rank, to: rank, ...prize })),
        { from: PRIZES.length + 1, to: TOP_SIZE, ...DEFAULT_PRIZE },
      ],
    };
  }

  /** Admin: every player with a Duell this week, ranked or not, and the Par table of pairs playing each other 3+ times. */
  function adminOverview(weekStart) {
    const now = clock.now();
    const unpaid = unpaidWeeks();
    // An unpaid ended week is ranked as it stands at its end, like the payout will.
    const week = weekStart !== undefined && unpaid.includes(weekStart) ? weekBounds(Date.parse(weekStart)) : weekBounds(now);
    const { rows, all } = rankWeek(week, Math.min(now, week.end));
    const rank = new Map(rows.map((r) => [r.userId, r.rank]));
    const standings = [...all.values()]
      .filter((r) => r.duells > 0 || r.excluded)
      .map((r) => ({ userId: r.userId, username: r.username, rank: rank.get(r.userId) ?? null, net: r.net, duells: r.duells, excluded: r.excluded, banned: r.banned }))
      .sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || y.net - x.net || x.username.localeCompare(y.username, "sv"));
    const pairs = new Map();
    for (const d of finishedInWeek.all(...COUNTED_STATUSES, new Date(week.start).toISOString(), new Date(week.end).toISOString())) {
      const [lo, hi] = d.a < d.b ? [d.a, d.b] : [d.b, d.a];
      const p = pairs.get(`${lo}|${hi}`) ?? { lo, hi, duells: 0, netToLo: 0 };
      const sign = d.result === "challenger" ? 1 : d.result === "opponent" ? -1 : 0;
      p.duells += 1;
      p.netToLo += (d.a === lo ? sign : -sign) * d.insats;
      pairs.set(`${lo}|${hi}`, p);
    }
    const par = [...pairs.values()].filter((p) => p.duells >= QUALIFYING_DUELLS)
      .map((p) => ({
        a: { userId: p.lo, username: all.get(p.lo).username }, b: { userId: p.hi, username: all.get(p.hi).username },
        duells: p.duells, netToA: p.netToLo,
      }))
      .sort((x, y) => y.duells - x.duells || Math.abs(y.netToA) - Math.abs(x.netToA));
    return { weekStart: new Date(week.start).toISOString(), weekEndsAt: new Date(week.end).toISOString(), unpaidWeeks: unpaid, standings, par };
  }

  /**
   * Leaves a player out of a week's prizes (or lets them back in). Nothing else changes: no Diamonds move.
   * `weekStart` (an ISO week start) picks an ended week that is still unpaid; the default is the current week.
   */
  function setExcluded(userId, excluded, weekStart) {
    if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(userId)) throw new AdminError(404, "Användaren hittades inte.");
    const week = weekStart === undefined ? new Date(weekBounds(clock.now()).start).toISOString() : weekStart;
    if (!unpaidWeeks().includes(week) && week !== new Date(weekBounds(clock.now()).start).toISOString()) {
      throw new AdminError(409, settledWeek.get(week) ? "Veckan är redan utbetald." : "Veckan går inte att ändra.");
    }
    if (settledWeek.get(week)) throw new AdminError(409, "Veckan är redan utbetald.");
    if (excluded) db.prepare("INSERT OR IGNORE INTO duelligan_exclusions (week_start, user_id) VALUES (?, ?)").run(week, userId);
    else db.prepare("DELETE FROM duelligan_exclusions WHERE week_start = ? AND user_id = ?").run(week, userId);
  }

  /** Week starts (ISO, oldest first) of ended weeks the payout has not settled yet, as `settle` would catch up on. */
  function unpaidWeeks() {
    const out = [];
    let week = weekBounds(weekBounds(clock.now()).start - 1);
    for (let i = 0; i < MAX_CATCH_UP_WEEKS && !settledWeek.get(new Date(week.start).toISOString()); i++) {
      out.unshift(new Date(week.start).toISOString());
      week = weekBounds(week.start - 1);
    }
    return out;
  }

  const settledWeek = db.prepare("SELECT * FROM duelligan_weeks WHERE week_start = ?");
  /** The final top of the week before `current`, once it has been settled. */
  function lastWeek(current) {
    const row = settledWeek.get(new Date(weekBounds(current.start - 1).start).toISOString());
    const top = row ? JSON.parse(row.top) : [];
    return top.length > 0 ? { endedAt: row.week_end, top } : null;
  }

  const insertWeek = db.prepare("INSERT OR IGNORE INTO duelligan_weeks (week_start, week_end, settled_at, top) VALUES (?, ?, ?, ?)");
  const insertPrize = db.prepare(
    `INSERT INTO duelligan_prizes (id, week_start, user_id, rank, diamonds, chest_type, packs_total)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  /**
   * Pays out every finished week that has not been settled yet, from the
   * standings at the week's end. Idempotent per week. The caller skips this
   * while the game is in Maintenance mode, so the prizes arrive on reopening.
   */
  function settle() {
    const now = clock.now();
    const due = [];
    let week = weekBounds(weekBounds(now).start - 1);
    for (let i = 0; i < MAX_CATCH_UP_WEEKS && !settledWeek.get(new Date(week.start).toISOString()); i++) {
      due.unshift(week);
      week = weekBounds(week.start - 1);
    }
    for (const w of due) {
      db.transaction(() => {
        const weekStart = new Date(w.start).toISOString();
        const { winners } = rankWeek(w, w.end);
        const top = JSON.stringify(winners.map(strip));
        if (insertWeek.run(weekStart, new Date(w.end).toISOString(), new Date(now).toISOString(), top).changes === 0) return;
        for (const r of winners) {
          const p = prizeFor(r.rank);
          insertPrize.run(newId(), weekStart, r.userId, r.rank, p.diamonds, p.chestType, p.packs);
        }
      })();
    }
  }

  const view = (row) => ({
    id: row.id, rank: row.rank, weekStart: row.week_start, diamonds: row.diamonds, chestType: row.chest_type,
    packsTotal: row.packs_total, packsLeft: row.packs_total - row.packs_opened, collected: row.collected_at !== null,
    collectionIds: grants.packCollectionIds(),
  });

  const pendingRows = db.prepare(
    `SELECT * FROM duelligan_prizes WHERE user_id = ? AND (collected_at IS NULL OR packs_opened < packs_total)
     ORDER BY week_start, rank`,
  );
  /** Prizes still waiting for the player: uncollected, or with Packs left to open. Never expire. */
  const pending = (userId) => pendingRows.all(userId).map(view);

  const prizeRow = db.prepare("SELECT * FROM duelligan_prizes WHERE id = ? AND user_id = ?");
  const owned = (userId, id) => {
    const row = prizeRow.get(id, userId);
    if (!row) throw new PrizeError(404, "Priset finns inte.");
    return row;
  };

  /** Credits the Diamonds and opens the Chest straight away. `credit` adds Diamonds to the player. */
  function collect(userId, id, { credit }) {
    let result;
    db.transaction(() => {
      const row = owned(userId, id);
      const claimed = db.prepare("UPDATE duelligan_prizes SET collected_at = ? WHERE id = ? AND collected_at IS NULL")
        .run(new Date(clock.now()).toISOString(), id).changes;
      if (claimed === 0) throw new PrizeError(409, "Priset är redan hämtat.");
      credit(userId, row.diamonds);
      const chest = row.chest_type ? grants.openChest(userId, row.chest_type) : null;
      result = { diamondsAwarded: row.diamonds, chest };
    })();
    return { ...result, prize: view(owned(userId, id)) };
  }

  /** Opens one of the prize's Packs from a Collection whose Pack is on sale. */
  function openPack(userId, id, collectionId) {
    let cards;
    db.transaction(() => {
      const row = owned(userId, id);
      if (row.collected_at === null) throw new PrizeError(409, "Hämta priset först.");
      if (row.packs_opened >= row.packs_total) throw new PrizeError(409, "Alla Packs i priset är redan öppnade.");
      if (!grants.packCollectionIds().includes(collectionId)) throw new PrizeError(400, "Det Packet går inte att välja just nu.");
      db.prepare("UPDATE duelligan_prizes SET packs_opened = packs_opened + 1 WHERE id = ?").run(id);
      cards = grants.openPack(userId, collectionId);
    })();
    return { cards, prize: view(owned(userId, id)) };
  }

  return { standings, settle, pending, collect, openPack, adminOverview, setExcluded };
}
