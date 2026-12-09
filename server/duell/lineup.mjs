// The Lineup (GLOSSARY: Lineup, Spelkort). Five slots, one per Spelkort 1-5, each
// holding one distinct Card from the player's own Collection. The Card is only a
// skin: no rule reads it. A slot whose Card left the Collection is empty (the
// triggers in db.mjs do that), and nothing is ever locked by a Lineup.
//
// Used by the Duell service and by the Collection code (grants call `autofill`).

export const LINEUP_SIZE = 5;

export class LineupError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * @param {{ db: import("better-sqlite3").Database,
 *           canPlay?: (cardId: string) => boolean }} deps  canPlay: false for a Card that may not be in a
 *   Lineup (a Julkort is a keepsake, never played in a Duell).
 */
export function createLineup({ db, canPlay = () => true }) {
  const rows = db.prepare("SELECT slot, card_id FROM lineups WHERE user_id = ?");
  const owns = db.prepare("SELECT 1 FROM owned_cards WHERE user_id = ? AND card_id = ? LIMIT 1");
  const clear = db.prepare("DELETE FROM lineups WHERE user_id = ?");
  const put = db.prepare("INSERT INTO lineups (user_id, slot, card_id) VALUES (?, ?, ?)");
  // Newest Card first: a Card's age is its newest Copy.
  const recentAll = db.prepare(
    "SELECT card_id FROM owned_cards WHERE user_id = ? GROUP BY card_id ORDER BY MAX(id) DESC",
  );
  const lineupCards = db.prepare("SELECT user_id, card_id FROM lineups");
  const scrubChallenger = db.prepare("UPDATE duell_rounds SET challenger_card = NULL WHERE challenger_card = ?");
  const scrubOpponent = db.prepare("UPDATE duell_rounds SET opponent_card = NULL WHERE opponent_card = ?");
  const dropSlot = db.prepare("DELETE FROM lineups WHERE user_id = ? AND card_id = ?");
  const playersWithoutLineup = db.prepare(
    `SELECT user_id FROM owned_cards WHERE user_id NOT IN (SELECT user_id FROM lineups)
     GROUP BY user_id HAVING COUNT(DISTINCT card_id) >= ${LINEUP_SIZE}`,
  );

  /** The five Cards by slot (null = empty). */
  function cards(userId) {
    const out = Array(LINEUP_SIZE).fill(null);
    for (const r of rows.all(userId)) out[r.slot - 1] = r.card_id;
    return out;
  }
  const view = (userId) => {
    const c = cards(userId);
    return { cards: c, complete: c.every((x) => x !== null) };
  };

  const write = (userId, list) => {
    clear.run(userId);
    list.forEach((cardId, i) => { if (cardId) put.run(userId, i + 1, cardId); });
  };

  const replace = db.transaction((userId, list) => {
    if (!Array.isArray(list) || list.length !== LINEUP_SIZE || list.some((c) => typeof c !== "string")) {
      throw new LineupError(400, `Lineup måste ha ${LINEUP_SIZE} kort.`);
    }
    if (new Set(list).size !== LINEUP_SIZE) throw new LineupError(400, "Alla fem kort i Lineup måste vara olika.");
    if (list.some((c) => !owns.get(userId, c))) throw new LineupError(400, "Du äger inte alla kort du valde.");
    if (list.some((c) => !canPlay(c))) throw new LineupError(400, "Julkort kan inte användas i Duell.");
    write(userId, list);
    return view(userId);
  });

  /** Put a Card in one slot; a Card already in another slot swaps places with it. */
  const setSlot = db.transaction((userId, slot, cardId) => {
    if (!Number.isInteger(slot) || slot < 1 || slot > LINEUP_SIZE) throw new LineupError(400, "Okänd plats i Lineup.");
    if (typeof cardId !== "string" || !owns.get(userId, cardId)) throw new LineupError(400, "Du äger inte det kortet.");
    if (!canPlay(cardId)) throw new LineupError(400, "Julkort kan inte användas i Duell.");
    const current = cards(userId);
    const from = current.indexOf(cardId);
    const displaced = current[slot - 1];
    current[slot - 1] = cardId;
    if (from >= 0 && from !== slot - 1) current[from] = displaced;
    write(userId, current);
    return view(userId);
  });

  /** A player with five different Cards and no Lineup gets their five newest, oldest in slot 1. */
  function autofill(userId) {
    if (rows.all(userId).length > 0) return;
    const newest = recentAll.all(userId).map((r) => r.card_id).filter(canPlay).slice(0, LINEUP_SIZE);
    if (newest.length < LINEUP_SIZE) return;
    write(userId, newest.reverse());
  }

  /**
   * Boot migration: idempotent. Empties slots holding a Card that may not be played (also in rounds already
   * played, where it is only a skin), then fills Lineup-less players.
   */
  function autofillAll() {
    for (const { card_id } of db.prepare("SELECT challenger_card AS card_id FROM duell_rounds UNION SELECT opponent_card FROM duell_rounds").all()) {
      if (card_id === null || canPlay(card_id)) continue;
      scrubChallenger.run(card_id);
      scrubOpponent.run(card_id);
    }
    for (const r of lineupCards.all()) if (!canPlay(r.card_id)) dropSlot.run(r.user_id, r.card_id);
    for (const { user_id } of playersWithoutLineup.all()) autofill(user_id);
  }

  return { view, cards, replace, setSlot, autofill, autofillAll };
}
