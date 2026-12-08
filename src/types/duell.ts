/** Shapes of the /api/duell responses (server/duell/duell.mjs). */

export type DuellPlayer = { id: string; username: string };

/** One Spelkort as the server defines it; the rank (1 weakest to 5 strongest) is what is displayed. */
export type SpelkortDef = { rank: number };
/** The Card a Spelkort shows (only a skin); null for an empty slot, a Card that left, an opponent not yet revealed, or an old round. */
export type DuellCard = { id: string; name: string; rarity: string; collectionId: string };
export type HandCard = SpelkortDef & { used: boolean; card: DuellCard | null };

export type DuellListItem = {
  id: string;
  insats: number;
  createdAt: string;
  challenger: DuellPlayer;
  opponent: DuellPlayer;
  /** A Botduell: the opponent is the bar's bot ("Peppe"). */
  bot: boolean;
};

export type DuellRecord = { won: number; drawn: number; lost: number };

export type DuellHistoryItem = {
  id: string;
  opponent: DuellPlayer;
  bot: boolean;
  insats: number;
  score: { you: number; opponent: number };
  result?: { outcome: "won" | "lost" | "draw"; diamonds: number };
  finishedAt: string;
};

export type OpenUtmaning = {
  id: string;
  insats: number;
  createdAt: string;
  creator: DuellPlayer & { record: DuellRecord };
  /** The player's own offer: marked "Din" and not takeable. */
  own: boolean;
};

export type DuellInProgress = DuellListItem & {
  round: number;
  score: { you: number; opponent: number };
  youPlayed: boolean;
  yourMove: boolean;
};

export type DuellOverview = {
  incoming: DuellListItem[];
  sent: DuellListItem[];
  inProgress: DuellInProgress[];
  /** Finished Duells from the last 30 days, Botduells included. */
  history: DuellHistoryItem[];
  /** Duells waiting on the player's move plus incoming Utmaningar. */
  badge: number;
};

export type DuellRoundLog = {
  round: number;
  poangkort: number;
  you: number;
  opponent: number;
  youCard: DuellCard | null;
  opponentCard: DuellCard | null;
  winner: "you" | "opponent" | null;
};

export type DuellView = {
  id: string;
  status: "pending" | "active" | "finished" | "declined" | "cancelled" | "cancelled_by_admin" | "expired";
  insats: number;
  you: DuellPlayer;
  opponent: DuellPlayer;
  spelkort: SpelkortDef[];
  round: number | null;
  poangkort: number | null;
  /** ISO time the current round must be played by; null when not active. */
  deadline: string | null;
  youPlayed: boolean;
  opponentPlayed: boolean;
  yourHand: HandCard[];
  opponentHand: HandCard[];
  score: { you: number; opponent: number };
  rounds: DuellRoundLog[];
  result?: { outcome: "won" | "lost" | "draw"; diamonds: number };
};

export type DuelliganRow = { username: string; rank: number | null; net: number; duells: number };
/** What the placements `from`–`to` win when the week ends. */
export type DuelliganPlacePrize = {
  from: number;
  to: number;
  diamonds: number;
  chestType: "bronze" | "silver" | "gold" | null;
  packs: number;
};
export type Duelligan = {
  prizes: DuelliganPlacePrize[];
  top: (DuelliganRow & { rank: number })[];
  you: DuelliganRow & { qualified: boolean };
  weekEndsAt: string;
  /** The previous week's final top (ties at 10th included), once its prizes are paid. */
  lastWeek: { endedAt: string; top: (DuelliganRow & { rank: number })[] } | null;
};
