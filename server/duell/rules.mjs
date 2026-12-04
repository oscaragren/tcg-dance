// The rules of a Duell (GLOSSARY): pure functions and constants, no database,
// clock or HTTP. Everything that decides who wins a round or a Duell lives here
// so the service and the tests share one definition, and later variants
// (Botduell, deadlines) reuse it unchanged.

/** The five Spelkort, weakest to strongest. `label` is the only thing players see, so renaming one is a one-line change. */
export const SPELKORT = [
  { rank: 1, label: "a" },
  { rank: 2, label: "b" },
  { rank: 3, label: "c" },
  { rank: 4, label: "d" },
  { rank: 5, label: "e" },
];

/** Poängkort are worth 1..ROUNDS points and each is used once, so a Duell has this many rounds. */
export const ROUNDS = SPELKORT.length;

export const MIN_INSATS = 5;
export const MAX_DUELLS_IN_PROGRESS = 5;
export const MAX_OPEN_CHALLENGES = 5;

/** Botduell: fixed Insats, a win pays back this much, and the bot's placeholder name. */
export const BOT_INSATS = 10;
export const BOT_WIN_PAYOUT = 12;
export const BOT_NAME = "Bartendern";

/** The bot's Spelkort for a round: uniformly at random among those it has not used (`used` is a list of ranks). */
export function botPick(random, used) {
  const unused = SPELKORT.map((s) => s.rank).filter((rank) => !used.includes(rank));
  return unused[Math.floor(random() * unused.length)];
}

export const isSpelkort = (value) => Number.isInteger(value) && value >= 1 && value <= SPELKORT.length;

/** The Poängkort 1..5 in a random order (Fisher-Yates) from the injected random source. */
export function shufflePoangkort(random) {
  const cards = Array.from({ length: ROUNDS }, (_, i) => i + 1);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Who takes a round: "challenger", "opponent", or null when the Spelkort are equal. */
export function roundWinner(challengerSpelkort, opponentSpelkort) {
  if (challengerSpelkort === opponentSpelkort) return null;
  return challengerSpelkort > opponentSpelkort ? "challenger" : "opponent";
}

/** Total points of both sides over resolved rounds `{ poangkort, challengerSpelkort, opponentSpelkort }`. */
export function score(rounds) {
  const total = { challenger: 0, opponent: 0 };
  for (const r of rounds) {
    const winner = roundWinner(r.challengerSpelkort, r.opponentSpelkort);
    if (winner) total[winner] += r.poangkort;
  }
  return total;
}

/** The result of a finished Duell: "challenger", "opponent" or "draw". */
export function outcome(total) {
  if (total.challenger === total.opponent) return "draw";
  return total.challenger > total.opponent ? "challenger" : "opponent";
}

/** A round must be played within 24 hours of starting; an unanswered Utmaning expires after 48 hours. */
export const ROUND_MS = 24 * 60 * 60 * 1000;
export const CHALLENGE_MS = 48 * 60 * 60 * 1000;

/** When the round that started at `startedAtMs` is due. */
export const roundDeadline = (startedAtMs) => startedAtMs + ROUND_MS;

/**
 * Result of a round whose deadline has passed: the side that did play wins,
 * and when neither (or, defensively, both) did it is a "draw". Returns null
 * while the deadline has not passed.
 */
export function deadlineResult({ challengerPlayed, opponentPlayed }, startedAtMs, nowMs) {
  if (nowMs < roundDeadline(startedAtMs)) return null;
  if (challengerPlayed === opponentPlayed) return "draw";
  return challengerPlayed ? "challenger" : "opponent";
}
