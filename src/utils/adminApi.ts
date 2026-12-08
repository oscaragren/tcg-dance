import type { GameEvent } from "../types/game";
import type { MaintenanceStatus } from "./gameApi";

export type AdminRarityStat = { total: number; remaining: number; bought: number };

export type AdminBanner =
  | { kind: "topup_pending"; collectionId: string; rare: number; epic: number }
  | { kind: "topup_fired"; collectionId: string; rare: number; epic: number; source: TopUpSource; at: string }
  | { kind: "rarity_sold_out"; collectionId: string; rarity: string }
  | { kind: "event_soon"; eventId: string; label: string; startsAt: string };

export type TopUpSource = "approved" | "manual" | "event";

export type AdminTopUpLogEntry = {
  id: number;
  collectionId: string;
  rare: number;
  epic: number;
  legendary: number;
  source: TopUpSource;
  at: string;
};

export type AdminPoolSkewRow = {
  collectionId: string;
  label: string;
  remaining: Record<string, number>;
  totalRemaining: number;
  /** Null when nothing is left in the Collection. */
  rarePlusShare: number | null;
  pending: { rare: number; epic: number } | null;
  topUps: AdminTopUpLogEntry[];
  soldOutCards: { cardId: string; rarity: string }[];
};

export type AdminPoolSkew = {
  thresholds: { trigger: number; target: number };
  collections: AdminPoolSkewRow[];
};

export type AdminOverview = {
  banners: AdminBanner[];
  userCount: number;
  totalOwnedCards: number;
  pool: {
    byRarity: Record<string, AdminRarityStat>;
    totalCards: number;
    totalRemaining: number;
    totalBought: number;
  };
};

export type AdminUser = {
  id: string;
  username: string;
  email: string;
  /** Null for accounts registered before names became mandatory. */
  firstName: string | null;
  lastName: string | null;
  createdAt: string;
  diamonds: number;
  totalCards: number;
  uniqueCards: number;
  /** ISO end time while banned, else null. */
  bannedUntil: string | null;
};

/** One trade from the inspected player's point of view. */
export type AdminUserTrade = {
  id: string;
  status: string;
  createdAt: string;
  direction: "sent" | "received";
  counterparty: { id: string; username: string };
  givesCardIds: string[];
  givesDiamonds: number;
  getsCardIds: string[];
  getsDiamonds: number;
  givesValue: number;
  getsValue: number;
  /** Positive when this player came out ahead. */
  netValue: number;
  ratio: number | null;
  isCounter: boolean;
  flags: AdminTradeFlag[];
};

export type AdminUpgrade = {
  id: number;
  collectionId: string;
  fromRarity: string;
  toRarity: string;
  /** One entry per copy used up. */
  consumedCardIds: string[];
  resultCardId: string;
  createdAt: string;
};

export type AdminLeader = { id: string; username: string; value: number; percent?: number };

export type AdminStats = {
  days: number;
  /** When logging of upgrades / economy events began (null = nothing logged yet). */
  since: { upgrades: string | null; events: string | null };
  totals: {
    players: number;
    newPlayers7d: number;
    activeToday: number;
    active7d: number;
    bannedNow: number;
    packsOpened: number;
    packsPerPlayer: number;
    upgrades: number;
    trades: number;
    tradesAccepted: number;
    tradesPending: number;
    acceptanceRate: number | null;
    diamondsInCirculation: number;
    cardsOwned: number;
  };
  daily: { date: string; signups: number; activePlayers: number; packs: number; upgrades: number; trades: number }[];
  diamondFlow: { daily: number; eventGifts: number; streakBonus: number; weeklyGoals: number; achievements: number; chestRewards: number; starterRewards: number; comebackGifts: number; julkalender: number; duelligan: number; packs: number; chests: number; slots: number };
  upgradesByTier: { from: string; to: string; count: number; cardsPerUpgrade: number }[];
  leaders: Record<"packs" | "upgrades" | "trades" | "diamonds" | "collection", AdminLeader[]>;
  topCards: { cardId: string; rarity: string; copies: number; owners: number }[];
  soldOutCards: number;
  recentUpgrades: (AdminUpgrade & { user: { id: string; username: string } })[];
};

export type AdminUserDetail = {
  user: {
    id: string;
    username: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    createdAt: string;
    bannedUntil: string | null;
    banReason: string | null;
  };
  state: {
    diamonds: number;
    lastDailyClaimDate: string | null;
    canClaimDailyDiamonds: boolean;
  };
  totals: {
    totalCards: number;
    uniqueCards: number;
    markedForTrade: number;
    chests: number;
    chestSlots: number;
    /** Dedicated per-type slots this player has bought. */
    chestSlotTypes: string[];
    achievementsClaimed: number;
    achievementsTotal: number;
    trades: number;
    tradesAccepted: number;
  };
  rarityCounts: Record<string, number>;
  cards: { cardId: string; count: number; markedForTrade: number }[];
  chests: { id: string; type: string; label: string; boughtAt: string; readyAt: string; ready: boolean }[];
  achievements: { id: string; title: string; reward: number | null; claimedAt: string }[];
  trades: AdminUserTrade[];
  partners: { id: string; username: string; acceptedTrades: number; netValue: number; flaggedTrades: number }[];
  packsOpened: number;
  upgrades: AdminUpgrade[];
  /** Logged Diamond movements, newest first; grants carry their reason. */
  diamondHistory: { type: string; diamonds: number; reason: string | null; createdAt: string }[];
  duell: { record: { won: number; drawn: number; lost: number }; reservedDiamonds: number };
};

export type AdminPoolEntry = {
  cardId: string;
  collectionId: string;
  rarity: string;
  total: number;
  remaining: number;
  bought: number;
};

export type AdminSpecialCard = {
  cardId: string;
  collectionId: string;
  total: number;
  remaining: number;
  owners: { id: string; username: string; firstName: string | null; lastName: string | null; count: number }[];
};

/** Why a trade or a pair of accounts was singled out. */
export type AdminTradeFlag = "gift" | "lopsided" | "very_lopsided" | "exclusive_pair";

export type AdminTrade = {
  id: string;
  status: string;
  createdAt: string;
  sender: { id: string; username: string };
  receiver: { id: string; username: string };
  offeredCardIds: string[];
  offeredDiamonds: number;
  requestedCardIds: string[];
  requestedDiamonds: number;
  /** Value handed over by each side, in the shared unit derived from the upgrade ladder. */
  senderValue: number;
  receiverValue: number;
  /** Positive when the sender came out ahead. */
  senderNet: number;
  /** Bigger side divided by smaller; null when one side gave nothing at all. */
  ratio: number | null;
  favours: "sender" | "receiver" | "even";
  flags: AdminTradeFlag[];
};

export type AdminTradePairUser = {
  id: string;
  username: string;
  email: string;
  createdAt: string;
};

export type AdminTradePair = {
  key: string;
  userA: AdminTradePairUser;
  userB: AdminTradePairUser;
  tradeCount: number;
  lopsidedCount: number;
  /** Net value that has flowed to userA across all their accepted trades. */
  netValueToA: number;
  firstTradeAt: string;
  lastTradeAt: string;
  /** How many distinct people each account has ever traded with. */
  partnersA: number;
  partnersB: number;
  /** True when neither account has traded with anyone but the other. */
  exclusive: boolean;
  /** Percent of the less-committed account's trades that are with this partner. */
  concentration: number;
  signupGapMinutes: number | null;
  registeredTogether: boolean;
};

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const json = (await response.json()) as { message?: string };
    if (json.message) return json.message;
  } catch {
    return "Oväntat serverfel.";
  }
  return "Oväntat serverfel.";
}

async function adminRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) },
    ...options,
  });
  if (!response.ok) throw new Error(await parseErrorMessage(response));
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function adminLogin(password: string): Promise<{ ok: true }> {
  return adminRequest<{ ok: true }>("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export async function adminLogout(): Promise<void> {
  await adminRequest<unknown>("/api/admin/logout", { method: "POST" });
}

export async function adminMe(): Promise<{ ok: true }> {
  return adminRequest<{ ok: true }>("/api/admin/me", { method: "GET" });
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return adminRequest<AdminOverview>("/api/admin/overview", { method: "GET" });
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  return adminRequest<AdminUser[]>("/api/admin/users", { method: "GET" });
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  return adminRequest<AdminUserDetail>(`/api/admin/users/${userId}`, { method: "GET" });
}

export async function fetchAdminPool(): Promise<AdminPoolEntry[]> {
  return adminRequest<AdminPoolEntry[]>("/api/admin/pool", { method: "GET" });
}

export async function fetchAdminSpecialCards(): Promise<AdminSpecialCard[]> {
  return adminRequest<AdminSpecialCard[]>("/api/admin/special-cards", { method: "GET" });
}

export async function fetchAdminStats(days: number): Promise<AdminStats> {
  return adminRequest<AdminStats>(`/api/admin/stats?days=${days}`, { method: "GET" });
}

export async function fetchAdminTrades(): Promise<AdminTrade[]> {
  return adminRequest<AdminTrade[]>("/api/admin/trades", { method: "GET" });
}

export async function reverseAdminTrade(tradeId: string): Promise<{ id: string; status: "reversed" }> {
  return adminRequest<{ id: string; status: "reversed" }>(`/api/admin/trades/${tradeId}/reverse`, { method: "POST" });
}

export async function fetchAdminTradePairs(): Promise<AdminTradePair[]> {
  return adminRequest<AdminTradePair[]>("/api/admin/trade-pairs", { method: "GET" });
}

export async function banAdminUser(
  userId: string,
  days: number,
  reason: string,
): Promise<{ bannedUntil: string; reason: string | null; cancelledTrades: number }> {
  return adminRequest(`/api/admin/users/${userId}/ban`, {
    method: "POST",
    body: JSON.stringify({ days, reason }),
  });
}

export async function unbanAdminUser(userId: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/users/${userId}/ban`, { method: "DELETE" });
}

export async function deleteAdminUser(userId: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/users/${userId}`, { method: "DELETE" });
}

export type AdminAnnouncement = {
  id: string;
  title: string;
  body: string;
  bannerText: string;
  createdAt: string;
};

export async function fetchAdminAnnouncements(): Promise<AdminAnnouncement[]> {
  return adminRequest<AdminAnnouncement[]>("/api/admin/announcements", { method: "GET" });
}

export async function createAdminAnnouncement(title: string, body: string): Promise<AdminAnnouncement> {
  return adminRequest<AdminAnnouncement>("/api/admin/announcements", {
    method: "POST",
    body: JSON.stringify({ title, body }),
  });
}

export async function setAdminAnnouncementBanner(id: string, text: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/announcements/${id}/banner`, {
    method: "PUT",
    body: JSON.stringify({ text }),
  });
}

export async function deleteAdminAnnouncement(id: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/announcements/${id}`, { method: "DELETE" });
}

export async function fetchAdminPoolSkew(): Promise<AdminPoolSkew> {
  return adminRequest<AdminPoolSkew>("/api/admin/pool-skew", { method: "GET" });
}

export async function approveAdminTopUp(collectionId: string, rare: number, epic: number, legendary = 0): Promise<void> {
  await adminRequest<unknown>(`/api/admin/topups/${collectionId}/approve`, {
    method: "POST",
    body: JSON.stringify({ rare, epic, legendary }),
  });
}

export async function dismissAdminTopUp(collectionId: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/topups/${collectionId}/dismiss`, { method: "POST" });
}

export async function topUpAdminNow(collectionId: string, rare: number, epic: number, legendary = 0): Promise<void> {
  await adminRequest<unknown>("/api/admin/topups/now", {
    method: "POST",
    body: JSON.stringify({ collectionId, rare, epic, legendary }),
  });
}

export type AdminEventStatus = "upcoming" | "running" | "finished";

/** What the builder sends; the server validates it. */
export type AdminEventDraft = {
  label: string;
  startsAt: string;
  endsAt: string;
  dailyDiamonds: number | null;
  chestWaitHours: Partial<Record<string, number>> | null;
  chestMultiplier: number | null;
  gift: GameEvent["gift"];
  topUpCollectionId: string | null;
};

export type AdminEvent = AdminEventDraft & {
  id: string;
  status: AdminEventStatus;
  topUpFiredAt: string | null;
};

export async function fetchAdminEvents(): Promise<AdminEvent[]> {
  return (await adminRequest<{ events: AdminEvent[] }>("/api/admin/events", { method: "GET" })).events;
}

export async function saveAdminEvent(id: string | null, draft: AdminEventDraft): Promise<void> {
  await adminRequest<unknown>(id ? `/api/admin/events/${id}` : "/api/admin/events", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(draft),
  });
}

export async function deleteAdminEvent(id: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/events/${id}`, { method: "DELETE" });
}

export async function endAdminEvent(id: string): Promise<void> {
  await adminRequest<unknown>(`/api/admin/events/${id}/end`, { method: "POST" });
}

export type AdminDiamondFlowDay = {
  date: string;
  sources: { daily: number; streak: number; weeklyGoals: number; achievements: number; chestPayouts: number; eventGifts: number; adminGrants: number; starterRewards: number; comebackGifts: number; julkalender: number; duelligan: number; botduellPayouts: number };
  sinks: { packs: number; chests: number; slots: number; botduellKept: number };
  earned: number;
  spent: number;
  /** Diamonds moved between players in Trades: neither earned nor spent. */
  tradeDiamonds: number;
  /** Duell Insatser held, given back, and paid from loser to winner (moving between players: neither earned nor spent). */
  duellHeld: number;
  duellReleased: number;
  duellPayouts: number;
  /** Botduell Diamonds paid out minus Diamonds the bot kept (created minus destroyed). */
  botduellNet: number;
  /** Diamonds put into reservations and returned from them: their own line, neither earned nor spent. */
  held: number;
  released: number;
  activePlayers: number;
  earnedPerActivePlayer: number | null;
};

export type AdminDiamondFlow = {
  target: number;
  days: AdminDiamondFlowDay[];
  totals: Omit<AdminDiamondFlowDay, "date" | "activePlayers" | "earnedPerActivePlayer">;
};

export async function fetchAdminDiamondFlow(days: number): Promise<AdminDiamondFlow> {
  return adminRequest<AdminDiamondFlow>(`/api/admin/diamond-flow?days=${days}`, { method: "GET" });
}

export async function grantAdminDiamonds(userId: string, amount: number, reason: string): Promise<{ diamonds: number }> {
  return adminRequest<{ diamonds: number }>(`/api/admin/users/${userId}/grant-diamonds`, {
    method: "POST",
    body: JSON.stringify({ amount, reason }),
  });
}

export type { MaintenanceStatus };

export async function fetchAdminMaintenance(): Promise<MaintenanceStatus> {
  return adminRequest<MaintenanceStatus>("/api/admin/maintenance", { method: "GET" });
}

export async function saveAdminMaintenance(body: { on: boolean; reopensAt?: string; note?: string }): Promise<MaintenanceStatus> {
  return adminRequest<MaintenanceStatus>("/api/admin/maintenance", { method: "PUT", body: JSON.stringify(body) });
}

// ── Julkalender ──
export type AdminLuckaReward =
  | { type: "diamonds"; amount: number }
  | { type: "chest"; chestType: string; label: string }
  | { type: "pack"; collectionId: string; label: string }
  | { type: "julkort"; card: { id: string; name: string } | null };

export type AdminLucka = {
  day: number;
  date: string | null;
  reward: AdminLuckaReward | null;
  /** Players who opened the Lucka. */
  opened: number;
  /** Of those, how many have opened its Chest or Pack (equals opened for Diamonds and the Julkort). */
  claimed: number;
  diamonds: number;
  copiesByRarity: Record<string, number>;
};

export type AdminJulkalender = {
  year: number | null;
  years: number[];
  today: number | null;
  players: number;
  problems: string[];
  luckor: AdminLucka[];
};

export async function fetchAdminJulkalender(year?: number): Promise<AdminJulkalender> {
  return adminRequest<AdminJulkalender>(`/api/admin/julkalender${year ? `?year=${year}` : ""}`, { method: "GET" });
}

export type AdminDuellPlayer = { id: string | null; username: string };
export type AdminDuell = {
  id: string;
  status: "active" | "finished" | "cancelled_by_admin";
  insats: number;
  bot: boolean;
  challenger: AdminDuellPlayer;
  opponent: AdminDuellPlayer;
  winner: AdminDuellPlayer | null;
  result: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
export type AdminDuellChallenge = {
  id: string;
  kind: "open" | "directed";
  insats: number;
  createdAt: string;
  creator: AdminDuellPlayer;
  target: AdminDuellPlayer | null;
};

export async function fetchAdminDuells(kind?: "bot" | "player"): Promise<{ duells: AdminDuell[]; challenges: AdminDuellChallenge[] }> {
  return adminRequest(`/api/admin/duells${kind ? `?kind=${kind}` : ""}`, { method: "GET" });
}

export type AdminBotFlag = "too_fast" | "steady" | "busy_hour" | "long_session";
export type AdminBotPlayer = {
  userId: string;
  username: string;
  duells: number;
  net: number;
  winRate: number;
  matchRate: number;
  medianMoveSeconds: number | null;
  tooFastMoves: number;
  busiestHour: number;
  longestSessionMinutes: number;
  flags: AdminBotFlag[];
};

export async function fetchAdminBotWatch(days: 1 | 7 | 30): Promise<{ days: number; players: AdminBotPlayer[] }> {
  return adminRequest(`/api/admin/botduells?days=${days}`, { method: "GET" });
}

export type AdminDuelligan = {
  weekStart: string;
  weekEndsAt: string;
  /** Ended weeks (ISO week starts) whose prizes have not been paid out yet; their exclusions can still change. */
  unpaidWeeks: string[];
  standings: { userId: string; username: string; rank: number | null; net: number; duells: number; excluded: boolean; banned: boolean }[];
  par: { a: { userId: string; username: string }; b: { userId: string; username: string }; duells: number; netToA: number }[];
};

export async function fetchAdminDuelligan(week?: string): Promise<AdminDuelligan> {
  return adminRequest(`/api/admin/duelligan${week ? `?week=${encodeURIComponent(week)}` : ""}`, { method: "GET" });
}

export async function setAdminDuelliganExclusion(userId: string, excluded: boolean, week?: string): Promise<{ ok: true }> {
  return adminRequest(`/api/admin/duelligan/exclusions/${userId}${week ? `?week=${encodeURIComponent(week)}` : ""}`, { method: excluded ? "POST" : "DELETE" });
}

export async function cancelAdminDuell(id: string): Promise<{ ok: true }> {
  return adminRequest(`/api/admin/duells/${id}/cancel`, { method: "POST" });
}

export async function cancelAdminChallenge(id: string): Promise<{ ok: true }> {
  return adminRequest(`/api/admin/challenges/${id}/cancel`, { method: "POST" });
}
