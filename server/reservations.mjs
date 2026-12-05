// Reserverade diamanter (GLOSSARY, ADR 0002): Diamonds held for something
// unfinished. Holding works by DEDUCTING from the player's balance, so every
// existing spend check keeps working unchanged; the reservation row records what
// the held Diamonds are for. A reservation is tied to a source (a Trade, or a
// Duell: its Utmaning, Öppen utmaning or Duell in progress) and is released (back to the holder) or
// transferred (to another player) when that source ends.
//
// None of these functions opens a transaction: callers wrap them in the same
// db.transaction as the state change that causes them, so both succeed or fail
// together.

/** Reservation source types. One shared place so callers never spell them out. */
export const TRADE_SOURCE = "trade";
export const DUELL_SOURCE = "duell";

export class InsufficientDiamonds extends Error {
  constructor() { super("Inte tillräckligt med diamanter."); this.code = "INSUFFICIENT_DIAMONDS"; }
}

/**
 * @param {{ db: import("better-sqlite3").Database, clock: { now(): number },
 *           logEvent: (userId: string, type: string, opts: { diamonds: number, reason?: string }) => void }} deps
 */
export function createReservations({ db, clock, logEvent }) {
  const getBalance = db.prepare("SELECT diamonds FROM player_state WHERE user_id = ?");
  const adjust = db.prepare("UPDATE player_state SET diamonds = diamonds + ? WHERE user_id = ?");
  const insert = db.prepare(
    "INSERT INTO reservations (user_id, source_type, source_id, amount, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  const existsStmt = db.prepare("SELECT 1 FROM reservations WHERE source_type = ? AND source_id = ? LIMIT 1");
  const forSource = db.prepare("SELECT * FROM reservations WHERE source_type = ? AND source_id = ?");
  const remove = db.prepare("DELETE FROM reservations WHERE id = ?");
  const totalStmt = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM reservations WHERE user_id = ?");
  const listStmt = db.prepare(
    "SELECT source_type, source_id, amount, created_at FROM reservations WHERE user_id = ? ORDER BY created_at, id",
  );

  return {
    /** Deduct `amount` from the holder's balance and record it against the source. Throws InsufficientDiamonds. */
    hold(userId, sourceType, sourceId, amount) {
      if (!(amount > 0)) return;
      if (this.balance(userId) < amount) throw new InsufficientDiamonds();
      adjust.run(-amount, userId);
      insert.run(userId, sourceType, sourceId, amount, new Date(clock.now()).toISOString());
      logEvent(userId, "diamonds_held", { diamonds: amount, reason: `${sourceType}:${sourceId}` });
    },

    /**
     * Give everything held for the source back to its holder(s), or only
     * `userId`'s share when given. Returns the Diamonds released.
     */
    release(sourceType, sourceId, userId = null) {
      let released = 0;
      for (const r of forSource.all(sourceType, sourceId)) {
        if (userId !== null && r.user_id !== userId) continue;
        adjust.run(r.amount, r.user_id);
        remove.run(r.id);
        logEvent(r.user_id, "diamonds_released", { diamonds: r.amount, reason: `${sourceType}:${sourceId}` });
        released += r.amount;
      }
      return released;
    },

    /**
     * Pay everything held for the source to `toUserId` and clear it (or only
     * `fromUserId`'s share when given). Logs `eventType` (default
     * "trade_diamonds") on the holder, like a Trade always has.
     * Returns the Diamonds moved.
     */
    transfer(sourceType, sourceId, toUserId, eventType = "trade_diamonds", fromUserId = null) {
      let moved = 0;
      for (const r of forSource.all(sourceType, sourceId)) {
        if (fromUserId !== null && r.user_id !== fromUserId) continue;
        adjust.run(r.amount, toUserId);
        remove.run(r.id);
        logEvent(r.user_id, eventType, { diamonds: r.amount, reason: `${sourceType}:${sourceId}` });
        moved += r.amount;
      }
      return moved;
    },

    /**
     * The held Diamonds are not given back: they leave the game (a lost
     * Botduell, where the bar keeps the Insats). Logs `eventType` on the holder.
     */
    consume(sourceType, sourceId, eventType) {
      let consumed = 0;
      for (const r of forSource.all(sourceType, sourceId)) {
        remove.run(r.id);
        logEvent(r.user_id, eventType, { diamonds: r.amount, reason: `${sourceType}:${sourceId}` });
        consumed += r.amount;
      }
      return consumed;
    },

    /** Create `amount` new Diamonds for the player (a won Botduell's extra payout), logged as `eventType`. */
    credit(userId, amount, eventType, reason) {
      adjust.run(amount, userId);
      logEvent(userId, eventType, { diamonds: amount, reason });
    },

    has(sourceType, sourceId) { return existsStmt.get(sourceType, sourceId) !== undefined; },

    /** The player's spendable balance (what is left after holds), or 0 without a player_state row. */
    balance(userId) { return getBalance.get(userId)?.diamonds ?? 0; },

    total(userId) { return totalStmt.get(userId).total; },

    list(userId) {
      return listStmt.all(userId).map((r) => ({
        sourceType: r.source_type, sourceId: r.source_id, amount: r.amount, createdAt: r.created_at,
      }));
    },
  };
}
