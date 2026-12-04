// Duelligan: the weekly ranking by net Diamonds from Duells against other
// players (GLOSSARY: Duelligan). Read-only over `duells`; a Duell counts in the
// week its `finished_at` falls in. The week runs Sunday 22:00 to the next
// Sunday 22:00 Swedish time.

export const QUALIFYING_DUELLS = 3;
export const TOP_SIZE = 10;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const COUNTED_STATUSES = ["finished", "forfeited"];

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

export function createDuelligan({ db, clock }) {
  const finishedInWeek = db.prepare(
    `SELECT challenger_user_id AS a, opponent_user_id AS b, insats, result FROM duells
     WHERE status IN (${COUNTED_STATUSES.map(() => "?").join(",")}) AND opponent_user_id IS NOT NULL AND is_bot = 0
       AND finished_at >= ? AND finished_at < ?`,
  );
  const users = db.prepare("SELECT id, username, banned_until FROM users");

  /** The top 10, the viewer's own row and the week's end. */
  function standings(viewerId) {
    const now = clock.now();
    const { start, end } = weekBounds(now);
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
    const rows = [];
    let viewer = null;
    for (const u of users.all()) {
      const t = tally.get(u.id) ?? { net: 0, duells: 0 };
      const row = { userId: u.id, username: u.username, net: t.net, duells: t.duells };
      if (u.id === viewerId) viewer = row;
      const banned = u.banned_until && Date.parse(u.banned_until) > now;
      if (!banned && t.duells >= QUALIFYING_DUELLS) rows.push(row);
    }
    rows.sort((x, y) => y.net - x.net || x.username.localeCompare(y.username, "sv"));
    rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].net === r.net ? rows[i - 1].rank : i + 1; });
    const strip = ({ userId, ...rest }) => rest;
    const mine = rows.find((r) => r.userId === viewerId);
    return {
      top: rows.slice(0, TOP_SIZE).map(strip),
      you: {
        username: viewer?.username, rank: mine?.rank ?? null, net: viewer?.net ?? 0, duells: viewer?.duells ?? 0,
        qualified: Boolean(mine),
      },
      weekEndsAt: new Date(end).toISOString(),
    };
  }

  return { standings };
}
