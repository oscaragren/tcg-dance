// The Duell service (GLOSSARY: Duell, Utmaning, Insats, Spelkort, Poängkort).
//
// A deep module: callers use a handful of verbs (challenge, accept, play, view,
// overview ...) and never touch the tables, the reservations or the rules. HTTP
// lives in routes.mjs, the rules in rules.mjs. Every verb runs in one
// transaction, so state, held Diamonds and payouts can never disagree.
//
// Where things live: an Öppen utmaning is a `duells` row with a NULL opponent
// and status "pending"; `startDuell` is the single place a pending row becomes
// an active Duell. `finishDuell` and `closeChallenge` settle the held Diamonds
// (deadlines, play and admin actions all go through them). A Botduell is a row
// with `is_bot` and no second player. Finished rows keep `result`,
// `finished_at` and their rounds for history and records.

import crypto from "node:crypto";
import { InsufficientDiamonds, DUELL_SOURCE } from "../reservations.mjs";
import {
  BOT_INSATS, BOT_NAME, BOT_WIN_PAYOUT, CHALLENGE_MS, MAX_DUELLS_IN_PROGRESS, MAX_OPEN_CHALLENGES, MIN_INSATS, ROUNDS, SPELKORT,
  botPick, deadlineResult, isSpelkort, outcome, roundDeadline, roundWinner, score, shufflePoangkort,
} from "./rules.mjs";

export class DuellError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const limitMessage = (who) =>
  `${who} har redan ${MAX_DUELLS_IN_PROGRESS} pågående Duell. Avsluta något först.`;

/**
 * @param {{ db: import("better-sqlite3").Database, clock: { now(): number }, random: () => number,
 *           reservations: ReturnType<typeof import("../reservations.mjs").createReservations>,
 *           ensurePlayerState: (userId: string) => void, lineup: ReturnType<typeof import("./lineup.mjs").createLineup>,
 *           catalogCards: { id: string, name: string, rarity: string, collectionId: string }[] }} deps
 */
export function createDuells({ db, clock, random, reservations, ensurePlayerState, lineup, catalogCards }) {
  const nowIso = () => new Date(clock.now()).toISOString();
  const cardsById = new Map(catalogCards.map((c) => [c.id, c]));
  /** A Card as the Duell views show it (the Card is only a skin), or null for an empty slot or an unknown id. */
  const showCard = (id) => {
    const c = id ? cardsById.get(id) : null;
    return c ? { id: c.id, name: c.name, rarity: c.rarity, collectionId: c.collectionId } : null;
  };
  /** Five different random Cards from the Card pool for Peppe, in Spelkort order. */
  function drawPeppeLineup() {
    const pool = catalogCards.map((c) => c.id);
    const picked = [];
    while (picked.length < 5 && pool.length > 0) picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    return picked;
  }

  const getDuell = db.prepare("SELECT * FROM duells WHERE id = ?");
  const getUser = db.prepare("SELECT id, username FROM users WHERE id = ?");
  const roundsOf = db.prepare("SELECT * FROM duell_rounds WHERE duell_id = ? ORDER BY round_no");
  const countActive = db.prepare(
    "SELECT COUNT(*) AS n FROM duells WHERE status = 'active' AND is_bot = 0 AND (challenger_user_id = ? OR opponent_user_id = ?)",
  );

  const user = (id) => getUser.get(id) ?? { id, username: "?" };
  const bot = { id: null, username: BOT_NAME };
  /** The participant `id` of a Duell row: the bar's bot when the Duell is a Botduell and the slot is empty. */
  const who = (row, id) => (row.is_bot && id === null ? bot : user(id));
  const botDuellInProgress = db.prepare(
    "SELECT 1 FROM duells WHERE is_bot = 1 AND status = 'active' AND challenger_user_id = ? LIMIT 1",
  );
  const inTransaction = (fn) => db.transaction(fn)();

  function load(id) {
    const row = getDuell.get(id);
    if (!row) throw new DuellError(404, "Duellen hittades inte.");
    return row;
  }
  const isParticipant = (row, userId) => row.challenger_user_id === userId || row.opponent_user_id === userId;
  const sideOf = (row, userId) => (row.challenger_user_id === userId ? "challenger" : "opponent");

  const countOpen = db.prepare("SELECT COUNT(*) AS n FROM duells WHERE status = 'pending' AND is_bot = 0 AND opponent_user_id IS NULL AND challenger_user_id = ?");
  function requireOpenRoom(userId) {
    if (countOpen.get(userId).n >= MAX_OPEN_CHALLENGES) {
      throw new DuellError(409, `Du har redan ${MAX_OPEN_CHALLENGES} öppna utmaningar. Avbryt eller vänta på en först.`);
    }
  }

  /** Every way into a Duell needs a complete Lineup; Duells already running never ask. */
  function requireLineup(userId) {
    if (!lineup.view(userId).complete) throw new DuellError(409, "Fyll din Lineup med fem kort innan du duellerar.");
  }

  function requireActiveRoom(userId, who) {
    if (countActive.get(userId, userId).n >= MAX_DUELLS_IN_PROGRESS) throw new DuellError(409, limitMessage(who));
  }

  function hold(userId, duellId, insats) {
    ensurePlayerState(userId);
    try { reservations.hold(userId, DUELL_SOURCE, duellId, insats); }
    catch (err) {
      if (err instanceof InsufficientDiamonds) throw new DuellError(400, err.message);
      throw err;
    }
  }

  // ── Challenges ─────────────────────────────────────────────────────────────

  function requireValidInsats(insats) {
    if (!Number.isInteger(insats) || insats < MIN_INSATS) {
      throw new DuellError(400, `Insatsen måste vara ett heltal på minst ${MIN_INSATS} diamanter.`);
    }
  }

  /** Send an Utmaning to one player and hold the sender's Insats. */
  function challenge(userId, { opponentUserId, insats }) {
    requireValidInsats(insats);
    if (typeof opponentUserId !== "string" || !opponentUserId) throw new DuellError(400, "Välj en spelare att utmana.");
    if (opponentUserId === userId) throw new DuellError(400, "Du kan inte utmana dig själv.");
    if (!getUser.get(opponentUserId)) throw new DuellError(404, "Spelaren hittades inte.");
    const id = crypto.randomUUID();
    inTransaction(() => {
      requireLineup(userId);
      requireActiveRoom(userId, "Du");
      insertPending(id, userId, opponentUserId, insats);
    });
    return { duellId: id };
  }

  function insertPending(id, userId, opponentUserId, insats) {
    db.prepare(
      "INSERT INTO duells (id, challenger_user_id, opponent_user_id, insats, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
    ).run(id, userId, opponentUserId, insats, nowIso());
    hold(userId, id, insats);
  }

  /** Publish an Öppen utmaning (no opponent): any other player can take it. */
  function publish(userId, { insats }) {
    requireValidInsats(insats);
    const id = crypto.randomUUID();
    inTransaction(() => {
      requireLineup(userId);
      requireOpenRoom(userId);
      insertPending(id, userId, null, insats);
    });
    return { duellId: id };
  }

  /** The first taker holds their Insats and starts the Duell; everyone else is told it is gone. */
  function take(userId, id) {
    inTransaction(() => {
      const row = getDuell.get(id);
      if (!row) throw new DuellError(404, "Den öppna utmaningen hittades inte.");
      // Once taken, the row carries the taker as opponent, so a late taker lands here.
      if (row.status === "active" || row.status === "finished") {
        throw new DuellError(409, "Den öppna utmaningen har redan tagits av någon annan.");
      }
      if (row.status !== "pending") throw new DuellError(409, "Den öppna utmaningen finns inte längre.");
      if (row.opponent_user_id !== null) throw new DuellError(404, "Den öppna utmaningen hittades inte.");
      if (row.challenger_user_id === userId) throw new DuellError(400, "Du kan inte ta din egen utmaning.");
      requireLineup(userId);
      requireActiveRoom(userId, "Du");
      requireActiveRoom(row.challenger_user_id, user(row.challenger_user_id).username);
      hold(userId, id, row.insats);
      db.prepare("UPDATE duells SET opponent_user_id = ? WHERE id = ?").run(userId, id);
      startDuell(row);
    });
  }

  const openRows = db.prepare("SELECT * FROM duells WHERE status = 'pending' AND opponent_user_id IS NULL AND is_bot = 0");

  /** Every open Öppen utmaning, by Insats (default, biggest first) or by date (newest first). */
  function listOpen(userId, sort = "insats") {
    const byDate = (a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
    const order = sort === "date" ? byDate : (a, b) => b.insats - a.insats || byDate(a, b);
    return openRows.all().sort(order).map((r) => ({
      id: r.id, insats: r.insats, createdAt: r.created_at,
      creator: { ...user(r.challenger_user_id), record: record(r.challenger_user_id) }, own: r.challenger_user_id === userId,
    }));
  }

  function pendingFor(id) {
    const row = load(id);
    if (row.status !== "pending") throw new DuellError(409, "Utmaningen är inte längre aktiv.");
    return row;
  }

  /** Ends an unanswered challenge as declined / cancelled / expired and refunds the sender. */
  function closeChallenge(id, status) {
    const changed = db.prepare("UPDATE duells SET status = ?, finished_at = ? WHERE id = ? AND status = 'pending'")
      .run(status, nowIso(), id).changes;
    if (changed === 0) return false;
    reservations.release(DUELL_SOURCE, id);
    return true;
  }

  /** The receiver takes the Utmaning: their Insats is held and the Duell starts. */
  function accept(userId, id) {
    inTransaction(() => {
      const row = pendingFor(id);
      if (row.opponent_user_id !== userId) throw new DuellError(403, "Utmaningen är inte till dig.");
      requireLineup(userId);
      requireActiveRoom(userId, "Du");
      requireActiveRoom(row.challenger_user_id, user(row.challenger_user_id).username);
      hold(userId, id, row.insats);
      startDuell(row);
    });
  }

  function decline(userId, id) {
    inTransaction(() => {
      const row = pendingFor(id);
      if (row.opponent_user_id !== userId) throw new DuellError(403, "Utmaningen är inte till dig.");
      closeChallenge(id, "declined");
    });
  }

  function cancel(userId, id) {
    inTransaction(() => {
      const row = pendingFor(id);
      if (row.challenger_user_id !== userId) throw new DuellError(403, "Bara den som skickade utmaningen kan avbryta den.");
      closeChallenge(id, "cancelled");
    });
  }

  /** A ban cancels every unanswered challenge the player sent, published or received, refunding each Insats. Duells in progress are left alone. */
  function cancelChallengesOf(userId) {
    const rows = db.prepare(
      "SELECT id FROM duells WHERE status = 'pending' AND is_bot = 0 AND (challenger_user_id = ? OR opponent_user_id = ?)",
    ).all(userId, userId);
    for (const { id } of rows) closeChallenge(id, "cancelled");
    return rows.length;
  }

  // ── Admin ──────────────────────────────────────────────────────────────────

  const adminDuells = db.prepare(
    "SELECT * FROM duells WHERE status != 'pending' ORDER BY COALESCE(finished_at, started_at, created_at) DESC, id",
  );
  const adminChallenges = db.prepare("SELECT * FROM duells WHERE status = 'pending' ORDER BY created_at DESC, id");

  /** Every Duell that has started (in progress, finished, cancelled) and every unanswered challenge, newest first. */
  function adminList(kind) {
    const keep = (r) => kind === "bot" ? r.is_bot === 1 : kind === "player" ? r.is_bot !== 1 : true;
    const duells = adminDuells.all().filter(keep).map((r) => ({
      id: r.id, status: r.status, insats: r.insats, bot: r.is_bot === 1,
      challenger: who(r, r.challenger_user_id), opponent: who(r, r.opponent_user_id),
      winner: r.result === "challenger" ? who(r, r.challenger_user_id) : r.result === "opponent" ? who(r, r.opponent_user_id) : null,
      result: r.result, createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at,
    }));
    const challenges = kind === "bot" ? [] : adminChallenges.all().filter((r) => !r.is_bot).map((r) => ({
      id: r.id, kind: r.opponent_user_id ? "directed" : "open", insats: r.insats, createdAt: r.created_at,
      creator: user(r.challenger_user_id), target: r.opponent_user_id ? user(r.opponent_user_id) : null,
    }));
    return { duells, challenges };
  }

  /** Ends a Duell in progress and gives both Insatser back; it counts for neither the record nor Duelligan. */
  function adminCancelDuell(id) {
    inTransaction(() => {
      const row = load(id);
      if (row.status !== "active") throw new DuellError(409, "Duellen pågår inte.");
      db.prepare("UPDATE duells SET status = 'cancelled_by_admin', finished_at = ? WHERE id = ?").run(nowIso(), id);
      reservations.release(DUELL_SOURCE, id);
    });
  }

  /** Cancels an unanswered challenge (open or directed) and returns its Insats. */
  function adminCancelChallenge(id) {
    inTransaction(() => {
      const row = load(id);
      if (row.status !== "pending") throw new DuellError(409, "Utmaningen är inte längre aktiv.");
      closeChallenge(id, "cancelled");
    });
  }

  // ── Play ───────────────────────────────────────────────────────────────────

  function startRound(duellId, roundNo, poangkort) {
    const isBot = getDuell.get(duellId).is_bot === 1;
    // The bot plays its Spelkort the moment the round starts; the view keeps it hidden until the player has played.
    const botSpelkort = isBot ? botPick(random, roundsOf.all(duellId).map((r) => r.opponent_spelkort)) : null;
    const botCard = botSpelkort ? (JSON.parse(getDuell.get(duellId).bot_lineup ?? "[]")[botSpelkort - 1] ?? null) : null;
    db.prepare("INSERT INTO duell_rounds (duell_id, round_no, poangkort, opponent_spelkort, opponent_card, started_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(duellId, roundNo, poangkort, botSpelkort, botCard, nowIso());
  }

  /** Start a Botduell: hold the fixed Insats and begin at once, the bot having already played round 1. */
  function startBotduell(userId) {
    const id = crypto.randomUUID();
    inTransaction(() => {
      requireLineup(userId);
      if (botDuellInProgress.get(userId)) throw new DuellError(409, "Du har redan en pågående Botduell.");
      db.prepare(
        "INSERT INTO duells (id, challenger_user_id, opponent_user_id, insats, status, created_at, is_bot, bot_lineup) VALUES (?, ?, NULL, ?, 'pending', ?, 1, ?)",
      ).run(id, userId, BOT_INSATS, nowIso(), JSON.stringify(drawPeppeLineup()));
      hold(userId, id, BOT_INSATS);
      startDuell(load(id));
    });
    return { duellId: id };
  }

  /** The one place a pending challenge becomes an active Duell, with its secret Poängkort order. */
  function startDuell(row) {
    const order = shufflePoangkort(random);
    db.prepare("UPDATE duells SET status = 'active', started_at = ?, poang_order = ? WHERE id = ?")
      .run(nowIso(), JSON.stringify(order), row.id);
    startRound(row.id, 1, order[0]);
  }

  const toResolved = (r) => ({
    round: r.round_no, poangkort: r.poangkort,
    challengerSpelkort: r.challenger_spelkort, opponentSpelkort: r.opponent_spelkort,
  });
  const isResolved = (r) => r.challenger_spelkort !== null && r.opponent_spelkort !== null;

  /** Play one Spelkort in the current round; resolves the round (and the Duell) when both have played. */
  function play(userId, id, spelkort) {
    if (!isSpelkort(spelkort)) throw new DuellError(400, "Välj ett av dina Spelkort.");
    inTransaction(() => {
      const row = load(id);
      if (!isParticipant(row, userId)) throw new DuellError(404, "Duellen hittades inte.");
      if (row.status !== "active") throw new DuellError(409, "Duellen pågår inte.");
      const side = sideOf(row, userId);
      const rounds = roundsOf.all(id);
      const current = rounds[rounds.length - 1];
      if (current[`${side}_spelkort`] !== null) throw new DuellError(409, "Du har redan spelat den här rundan.");
      if (rounds.some((r) => r[`${side}_spelkort`] === spelkort)) throw new DuellError(409, "Du har redan spelat det Spelkortet.");
      // The round keeps the Card shown now (null when the slot is empty), whatever happens to the Lineup later.
      db.prepare(`UPDATE duell_rounds SET ${side}_spelkort = ?, ${side}_card = ? WHERE duell_id = ? AND round_no = ?`)
        .run(spelkort, lineup.cards(userId)[spelkort - 1], id, current.round_no);
      const updated = roundsOf.all(id);
      if (!isResolved(updated[updated.length - 1])) return;
      if (updated.length < ROUNDS) {
        startRound(id, updated.length + 1, JSON.parse(row.poang_order)[updated.length]);
        return;
      }
      finishDuell(id, outcome(score(updated.map(toResolved))));
    });
  }

  /**
   * Ends an active Duell and pays out: `winner` is "challenger", "opponent" or
   * "draw" (both Insatser back). The loser's Insats moves to the winner (logged
   * as moving between players), the winner's own Insats is released.
   * `atMs` is when it ended: a forfeit settled late is dated at its deadline.
   */
  function finishDuell(id, winner, atMs = clock.now()) {
    const row = load(id);
    db.prepare("UPDATE duells SET status = 'finished', finished_at = ?, result = ? WHERE id = ? AND status = 'active'")
      .run(new Date(atMs).toISOString(), winner, id);
    if (winner === "draw") { reservations.release(DUELL_SOURCE, id); return; }
    if (row.is_bot) {
      // Not zero-sum: the bar pays 2 on top of a won Insats, or keeps a lost one.
      if (winner === "challenger") {
        reservations.release(DUELL_SOURCE, id);
        reservations.credit(row.challenger_user_id, BOT_WIN_PAYOUT - row.insats, "botduell_created", `${DUELL_SOURCE}:${id}`);
      } else reservations.consume(DUELL_SOURCE, id, "botduell_kept");
      return;
    }
    const winnerId = winner === "challenger" ? row.challenger_user_id : row.opponent_user_id;
    const loserId = winner === "challenger" ? row.opponent_user_id : row.challenger_user_id;
    reservations.release(DUELL_SOURCE, id, winnerId);
    reservations.transfer(DUELL_SOURCE, id, winnerId, "duell_diamonds", loserId);
  }

  // ── Deadlines ──────────────────────────────────────────────────────────────

  const staleChallenges = db.prepare("SELECT id FROM duells WHERE status = 'pending' AND created_at <= ?");
  const activeRounds = db.prepare(
    `SELECT d.id, r.started_at, r.challenger_spelkort, r.opponent_spelkort FROM duells d
     JOIN duell_rounds r ON r.duell_id = d.id AND r.round_no = (SELECT MAX(round_no) FROM duell_rounds WHERE duell_id = d.id)
     WHERE d.status = 'active'`,
  );

  /**
   * Applies every elapsed deadline: unanswered Utmaningar expire (Insats back),
   * and a round not played in time ends the Duell (forfeit, or a draw when
   * both missed). Runs whenever someone uses the game and on the sweep.
   */
  function settleExpired() {
    const now = clock.now();
    const stale = staleChallenges.all(new Date(now - CHALLENGE_MS).toISOString());
    const late = activeRounds.all().map((r) => ({
      id: r.id,
      deadline: roundDeadline(Date.parse(r.started_at)),
      result: deadlineResult(
        { challengerPlayed: r.challenger_spelkort !== null, opponentPlayed: r.opponent_spelkort !== null },
        Date.parse(r.started_at), now,
      ),
    })).filter((r) => r.result);
    if (stale.length === 0 && late.length === 0) return;
    inTransaction(() => {
      for (const { id } of stale) closeChallenge(id, "expired");
      for (const { id, result, deadline } of late) finishDuell(id, result, deadline);
    });
  }

  // ── Views ──────────────────────────────────────────────────────────────────

  /**
   * One side's five Spelkort: used ones show the Card stored when they were played, unused ones the
   * current Lineup (`lineupCards`, all null when it must stay hidden). An empty slot has no card.
   */
  const handFor = (rounds, side, visibleRounds, lineupCards) => SPELKORT.map((s) => {
    const played = visibleRounds(rounds).find((r) => r[`${side}_spelkort`] === s.rank);
    return { ...s, used: !!played, card: showCard(played ? played[`${side}_card`] : lineupCards[s.rank - 1]) };
  });

  const NO_CARDS = Array(5).fill(null);
  /** The opponent's Lineup, only once the Duell has started (never on an Utmaning). */
  const opponentLineup = (row, otherId) => {
    if (row.status === "pending") return NO_CARDS;
    return row.is_bot ? JSON.parse(row.bot_lineup ?? "[]").concat(NO_CARDS).slice(0, 5) : lineup.cards(otherId);
  };

  /** One Duell as the given participant may see it: the opponent's current Spelkort is never included. */
  function view(userId, id) {
    const row = getDuell.get(id);
    if (!row || !isParticipant(row, userId)) throw new DuellError(404, "Duellen hittades inte.");
    const me = sideOf(row, userId);
    const them = me === "challenger" ? "opponent" : "challenger";
    const otherId = me === "challenger" ? row.opponent_user_id : row.challenger_user_id;
    const rounds = row.status === "pending" ? [] : roundsOf.all(id);
    const resolved = rounds.filter(isResolved);
    const current = row.status === "active" ? rounds[rounds.length - 1] : null;
    const total = score(resolved.map(toResolved));
    const out = {
      id, status: row.status, insats: row.insats,
      you: user(userId), opponent: who(row, otherId), bot: row.is_bot === 1,
      spelkort: SPELKORT,
      round: current ? current.round_no : null,
      poangkort: current ? current.poangkort : null,
      deadline: current ? new Date(roundDeadline(Date.parse(current.started_at))).toISOString() : null,
      youPlayed: current ? current[`${me}_spelkort`] !== null : false,
      opponentPlayed: current ? current[`${them}_spelkort`] !== null : false,
      yourHand: handFor(rounds, me, (rs) => rs, lineup.cards(userId)),
      opponentHand: handFor(rounds, them, (rs) => rs.filter(isResolved), opponentLineup(row, otherId)),
      score: { you: total[me], opponent: total[them] },
      rounds: resolved.map((r) => {
        const w = roundWinner(r.challenger_spelkort, r.opponent_spelkort);
        return {
          round: r.round_no, poangkort: r.poangkort,
          you: r[`${me}_spelkort`], opponent: r[`${them}_spelkort`],
          youCard: showCard(r[`${me}_card`]), opponentCard: showCard(r[`${them}_card`]),
          winner: w === null ? null : w === me ? "you" : "opponent",
        };
      }),
      createdAt: row.created_at,
    };
    if (row.status === "finished") {
      const won = row.is_bot ? BOT_WIN_PAYOUT - row.insats : row.insats;
      out.result = row.result === "draw"
        ? { outcome: "draw", diamonds: 0 }
        : row.result === me ? { outcome: "won", diamonds: won } : { outcome: "lost", diamonds: -row.insats };
    }
    return out;
  }

  const listFor = db.prepare(
    "SELECT id FROM duells WHERE status IN ('pending', 'active') AND (challenger_user_id = ? OR opponent_user_id = ?) ORDER BY created_at, id",
  );

  const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;
  const historyFor = db.prepare(
    "SELECT id FROM duells WHERE status = 'finished' AND finished_at >= ? AND (challenger_user_id = ? OR opponent_user_id = ?) ORDER BY finished_at DESC, id",
  );
  const finishedAgainstPlayers = db.prepare(
    "SELECT challenger_user_id AS c, result FROM duells WHERE status = 'finished' AND is_bot = 0 AND (challenger_user_id = ? OR opponent_user_id = ?)",
  );

  /** All-time won/drawn/lost against people (forfeits included, Botduells excluded). Read from Duell rows, which are never deleted. */
  function record(userId) {
    const out = { won: 0, drawn: 0, lost: 0 };
    for (const r of finishedAgainstPlayers.all(userId, userId)) {
      if (r.result === "draw") out.drawn++;
      else if ((r.result === "challenger") === (r.c === userId)) out.won++;
      else out.lost++;
    }
    return out;
  }

  /** The player's finished Duells from the last 30 days (Botduells included), newest first. */
  function history(userId) {
    const since = new Date(clock.now() - HISTORY_MS).toISOString();
    return historyFor.all(since, userId, userId).map(({ id }) => {
      const v = view(userId, id);
      return { id, opponent: v.opponent, bot: v.bot, insats: v.insats, score: v.score, result: v.result, finishedAt: getDuell.get(id).finished_at };
    });
  }

  /** The Duell tab: incoming and sent Utmaningar, Duells in progress and 30-day history. */
  function overview(userId) {
    const out = { incoming: [], sent: [], inProgress: [], history: history(userId), badge: 0 };
    for (const { id } of listFor.all(userId, userId)) {
      const row = getDuell.get(id);
      const v = view(userId, id);
      const item = {
        id, insats: row.insats, createdAt: row.created_at,
        challenger: user(row.challenger_user_id), opponent: who(row, row.opponent_user_id), bot: row.is_bot === 1,
      };
      if (row.status === "active") {
        out.inProgress.push({ ...item, round: v.round, score: v.score, youPlayed: v.youPlayed, yourMove: !v.youPlayed });
      } else if (row.opponent_user_id === userId) out.incoming.push(item);
      else if (row.opponent_user_id !== null) out.sent.push(item);
    }
    // Duells waiting on the player's move plus incoming Utmaningar: the Duell tab's badge.
    out.badge = out.incoming.length + out.inProgress.filter((d) => d.yourMove).length;
    return out;
  }

  const incomingCount = db.prepare(
    "SELECT COUNT(*) AS n FROM duells WHERE status = 'pending' AND is_bot = 0 AND opponent_user_id = ?",
  );
  const yourMoveCount = db.prepare(
    `SELECT COUNT(*) AS n FROM duells d
     JOIN duell_rounds r ON r.duell_id = d.id AND r.round_no = (SELECT MAX(round_no) FROM duell_rounds WHERE duell_id = d.id)
     WHERE d.status = 'active' AND (
       (d.challenger_user_id = ? AND r.challenger_spelkort IS NULL) OR (d.opponent_user_id = ? AND r.opponent_spelkort IS NULL))`,
  );

  /** Duells waiting on the player's move plus incoming Utmaningar. */
  const badge = (userId) => incomingCount.get(userId).n + yourMoveCount.get(userId, userId).n;

  /** Label for what a reservation held for Duell `id` is for, as `userId` sees it. */
  function reservationLabel(userId, id) {
    const row = getDuell.get(id);
    if (!row) return "Duell";
    const otherId = row.challenger_user_id === userId ? row.opponent_user_id : row.challenger_user_id;
    const other = row.is_bot ? BOT_NAME : otherId ? user(otherId).username : null;
    if (row.status === "pending") return other ? `Utmaning till ${other}` : "Öppen utmaning";
    return other ? `Duell mot ${other}` : "Duell";
  }

  return { startBotduell, challenge, publish, take, listOpen, accept, decline, cancel, play, view, overview, record, badge, reservationLabel, closeChallenge, cancelChallengesOf, adminList, adminCancelDuell, adminCancelChallenge, finishDuell, settleExpired };
}
