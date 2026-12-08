// Botduell watch (admin): per-player pace and winnings in Botduells, to spot
// farming by script. Read-only over `duells` and `duell_rounds`. A flag is a
// reason to look closer, never a verdict, and nothing is blocked by it.
import { BOT_WIN_PAYOUT } from "./rules.mjs";

// The game page locks input for about 3 s while a round plays out (REVEAL_STEPS
// in DuellGamePage), so from round 2 a quicker move did not come from the page.
export const TOO_FAST_MS = 2_500;
export const TOO_FAST_MOVES = 5;
export const BUSY_HOUR_DUELLS = 90;
export const LONG_SESSION_MS = 2 * 60 * 60 * 1000;
export const STEADY_MIN_MOVES = 50;
export const STEADY_VARIATION = 0.2;
/** A pause this long ends a session; slower moves are also left out of the pace figures. */
const SESSION_BREAK_MS = 10 * 60 * 1000;
const PAUSE_MOVE_MS = 60 * 1000;
const HOUR = 60 * 60 * 1000;

const median = (values) => {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Standard deviation relative to the mean: near 0 for a timer, high for a person. */
function variation(values) {
  if (values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean === 0) return 0;
  return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length) / mean;
}

/** The most start times (ascending) falling within any one hour. */
function busiestHour(starts) {
  let best = 0;
  for (let from = 0, to = 0; to < starts.length; to++) {
    while (starts[to] - starts[from] >= HOUR) from++;
    best = Math.max(best, to - from + 1);
  }
  return best;
}

/** The longest stretch of Duells (`[start, end]`, by start) with no break of SESSION_BREAK_MS. */
function longestSession(spans) {
  let best = 0, start = null, end = null;
  for (const [s, e] of spans) {
    if (start === null || s - end >= SESSION_BREAK_MS) { start = s; end = e; }
    else end = Math.max(end, e);
    best = Math.max(best, end - start);
  }
  return best;
}

export function createBotWatch({ db, clock }) {
  const roundsSince = db.prepare(
    `SELECT d.id, d.challenger_user_id AS userId, u.username, d.insats, d.result, d.started_at, d.finished_at,
            r.round_no, r.poangkort, r.challenger_spelkort AS spelkort, r.started_at AS round_started_at
     FROM duells d
     JOIN users u ON u.id = d.challenger_user_id
     JOIN duell_rounds r ON r.duell_id = d.id
     WHERE d.is_bot = 1 AND d.status = 'finished' AND d.finished_at >= ?
     ORDER BY d.started_at, d.id, r.round_no`,
  );

  /** Everyone with a finished Botduell in the last `days` days, the most flagged and then the biggest winners first. */
  function overview(days) {
    const duells = new Map();
    for (const row of roundsSince.all(new Date(clock.now() - days * 24 * HOUR).toISOString())) {
      if (!duells.has(row.id)) duells.set(row.id, { ...row, rounds: [] });
      duells.get(row.id).rounds.push(row);
    }
    const players = new Map();
    for (const d of duells.values()) {
      const p = players.get(d.userId)
        ?? { userId: d.userId, username: d.username, duells: 0, wins: 0, net: 0, moves: [], tooFast: 0, spans: [], played: 0, matched: 0 };
      players.set(d.userId, p);
      p.duells += 1;
      if (d.result === "challenger") { p.wins += 1; p.net += BOT_WIN_PAYOUT - d.insats; }
      else if (d.result === "opponent") p.net -= d.insats;
      p.spans.push([Date.parse(d.started_at), Date.parse(d.finished_at)]);
      d.rounds.forEach((r, i) => {
        if (r.spelkort === null) return; // missed: the Duell ran out of time
        p.played += 1;
        if (r.spelkort === r.poangkort) p.matched += 1;
        const took = Date.parse(d.rounds[i + 1]?.round_started_at ?? d.finished_at) - Date.parse(r.round_started_at);
        if (took < PAUSE_MOVE_MS) p.moves.push(took);
        if (r.round_no > 1 && took < TOO_FAST_MS) p.tooFast += 1;
      });
    }
    const rows = [...players.values()].map((p) => {
      const busiest = busiestHour(p.spans.map(([s]) => s));
      const session = longestSession(p.spans);
      const spread = variation(p.moves);
      const flags = [];
      if (p.tooFast >= TOO_FAST_MOVES) flags.push("too_fast");
      if (p.moves.length >= STEADY_MIN_MOVES && spread < STEADY_VARIATION) flags.push("steady");
      if (busiest >= BUSY_HOUR_DUELLS) flags.push("busy_hour");
      if (session >= LONG_SESSION_MS) flags.push("long_session");
      const move = median(p.moves);
      return {
        userId: p.userId, username: p.username, duells: p.duells, net: p.net,
        winRate: p.wins / p.duells,
        matchRate: p.played ? p.matched / p.played : 0,
        medianMoveSeconds: move === null ? null : Math.round(move / 100) / 10,
        tooFastMoves: p.tooFast,
        busiestHour: busiest,
        longestSessionMinutes: Math.round(session / 60_000),
        flags,
      };
    });
    rows.sort((a, b) => b.flags.length - a.flags.length || b.net - a.net || a.username.localeCompare(b.username, "sv"));
    return { days, players: rows };
  }

  return { overview };
}
