import type { Achievement, ClaimLuckaResponse, JulkalenderResponse, OpenLuckaResponse, AnnouncementBanner, AnnouncementsResponse, BuyPackResponse, CardForTrade, CollectionAvailability, ChestsMutationResponse, ChestsResponse, ChestType, ClaimAchievementResponse, ClaimDailyDiamondsResponse, ClaimWeeklyGoalResponse, CollectChestResponse, ComebackSummary, StarterResponse, CollectionProgress, GameState, LeaderboardEntry, MarketTraderForCard, PlayerProfile, Trade, TradeMatch, Trophy, UpgradePick, UpgradeResponse, UserSearchResult, WaitingResponse, WeeklyGoalsResponse, WhatsNewSheet } from "../types/game";

export const MAINTENANCE_EVENT = "tcg:maintenance";

export type MaintenanceStatus = { on: boolean; reopensAt: string | null; note: string | null };

export async function fetchMaintenance(): Promise<MaintenanceStatus> {
  const response = await fetch("/api/maintenance", { credentials: "include" });
  if (!response.ok) throw new Error("Maintenance status unavailable.");
  return (await response.json()) as MaintenanceStatus;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const json = (await response.json()) as { message?: string };
    if (json.message) {
      return json.message;
    }
  } catch {
    return "Unexpected server error.";
  }
  return "Unexpected server error.";
}

export async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    // Maintenance mode: tell the app shell, which swaps in the "Vi uppdaterar" page.
    if (response.status === 503) window.dispatchEvent(new Event(MAINTENANCE_EVENT));
    throw new Error(await parseErrorMessage(response));
  }

  if (response.status === 204) return undefined as T;
  const payload = (await response.json()) as T;
  broadcastDiamonds(payload);
  return payload;
}

/**
 * Every endpoint that moves diamonds returns the fresh GameState (either as the
 * body itself or under `state`). Sniffing that here means the header balance
 * updates after a purchase, chest, upgrade, achievement or trade without each
 * call site having to remember to tell it.
 */
export const DIAMONDS_EVENT = "tcg:diamonds";
export const RESERVED_EVENT = "tcg:reserved";

export type ReservedDiamonds = {
  total: number;
  reservations: { label: string; sourceType: string; sourceId: string; amount: number; createdAt: string }[];
};

export async function fetchReservedDiamonds(): Promise<ReservedDiamonds> {
  return requestJson<ReservedDiamonds>("/api/game/reserved-diamonds", { method: "GET" });
}

function broadcastDiamonds(payload: unknown) {
  if (typeof window === "undefined" || !payload || typeof payload !== "object") return;

  const record = payload as Record<string, unknown>;
  const state = (record.state ?? record) as Record<string, unknown> | undefined;
  const diamonds = state?.diamonds;

  // Only a real GameState carries both of these; guards against a stray
  // `diamonds` field on some other payload.
  if (typeof diamonds !== "number" || !Array.isArray(state?.ownedCardIds)) return;

  window.dispatchEvent(new CustomEvent<number>(DIAMONDS_EVENT, { detail: diamonds }));
  if (typeof state?.reservedDiamonds === "number") {
    window.dispatchEvent(new CustomEvent<number>(RESERVED_EVENT, { detail: state.reservedDiamonds }));
  }
}

export async function fetchGameState(): Promise<GameState> {
  return requestJson<GameState>("/api/game/state", { method: "GET" });
}

export async function claimDailyDiamonds(): Promise<ClaimDailyDiamondsResponse> {
  return requestJson<ClaimDailyDiamondsResponse>("/api/game/claim-daily-diamonds", { method: "POST" });
}

export async function fetchAvailability(): Promise<CollectionAvailability> {
  return requestJson<CollectionAvailability>("/api/game/availability", { method: "GET" });
}

export async function buyPack(collectionId: string, quantity = 1): Promise<BuyPackResponse> {
  return requestJson<BuyPackResponse>("/api/game/buy-pack", {
    method: "POST",
    body: JSON.stringify({ collectionId, quantity }),
  });
}

export async function setCardKept(cardId: string, keep: boolean): Promise<{ cardId: string; keep: boolean }> {
  return requestJson<{ cardId: string; keep: boolean }>(`/api/game/keep/${encodeURIComponent(cardId)}`, {
    method: "PUT",
    body: JSON.stringify({ keep }),
  });
}

export async function claimEventGift(eventId: string): Promise<void> {
  await requestJson<unknown>(`/api/game/events/${eventId}/gift`, { method: "POST" });
}

export async function getUserCardsForTrade(userId: string): Promise<{ cards: CardForTrade[] }> {
  return requestJson<{ cards: CardForTrade[] }>(`/api/users/${userId}/cards-for-trade`, { method: "GET" });
}

export async function searchUsers(q: string): Promise<UserSearchResult[]> {
  return requestJson<UserSearchResult[]>(`/api/users/search?q=${encodeURIComponent(q)}`, { method: "GET" });
}

export async function fetchUpgradePick(collectionId: string, rarity: string): Promise<UpgradePick> {
  return requestJson<UpgradePick>(`/api/game/upgrade/pick/${encodeURIComponent(collectionId)}/${encodeURIComponent(rarity)}`, { method: "GET" });
}

export async function upgradeCards(cardIds: string[]): Promise<UpgradeResponse> {
  return requestJson<UpgradeResponse>("/api/game/upgrade", {
    method: "POST",
    body: JSON.stringify({ cardIds }),
  });
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  return requestJson<LeaderboardEntry[]>("/api/leaderboard", { method: "GET" });
}

export async function fetchAchievements(): Promise<Achievement[]> {
  return requestJson<Achievement[]>("/api/achievements", { method: "GET" });
}

export async function claimAchievement(achievementId: string): Promise<ClaimAchievementResponse> {
  return requestJson<ClaimAchievementResponse>(`/api/achievements/${achievementId}/claim`, { method: "POST" });
}

export async function fetchWeeklyGoals(): Promise<WeeklyGoalsResponse> {
  return requestJson<WeeklyGoalsResponse>("/api/game/weekly-goals", { method: "GET" });
}

export async function claimWeeklyGoal(goalId: string): Promise<ClaimWeeklyGoalResponse> {
  return requestJson<ClaimWeeklyGoalResponse>(`/api/game/weekly-goals/${goalId}/claim`, { method: "POST" });
}

export async function getUserCards(userId: string): Promise<{ ownedCardIds: string[] }> {
  return requestJson<{ ownedCardIds: string[] }>(`/api/users/${userId}/cards`, { method: "GET" });
}

export async function fetchMyTrades(): Promise<Trade[]> {
  return requestJson<Trade[]>("/api/trade", { method: "GET" });
}

/** Answer a pending incoming trade with your own terms. Closes the original. */
export async function counterTrade(
  tradeId: string,
  payload: {
    offeredCardIds: string[];
    offeredDiamonds: number;
    requestedCardIds: string[];
    requestedDiamonds: number;
  },
): Promise<{ tradeId: string }> {
  return requestJson<{ tradeId: string }>(`/api/trade/${tradeId}/counter`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createTrade(payload: {
  receiverUserId: string;
  offeredCardIds: string[];
  offeredDiamonds: number;
  requestedCardIds: string[];
  requestedDiamonds: number;
}): Promise<{ tradeId: string }> {
  return requestJson<{ tradeId: string }>("/api/trade", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function acceptTrade(tradeId: string): Promise<{ state: GameState }> {
  return requestJson<{ state: GameState }>(`/api/trade/${tradeId}/accept`, { method: "POST" });
}

export async function rejectTrade(tradeId: string): Promise<void> {
  await requestJson<unknown>(`/api/trade/${tradeId}/reject`, { method: "POST" });
}

export async function cancelTrade(tradeId: string): Promise<void> {
  await requestJson<unknown>(`/api/trade/${tradeId}/cancel`, { method: "POST" });
}

/** Favoriter: private, one-way bookmarks. */
export async function fetchFavoriter(): Promise<UserSearchResult[]> {
  return (await requestJson<{ favoriter: UserSearchResult[] }>("/api/favoriter", { method: "GET" })).favoriter;
}

export async function setFavorit(userId: string, favorit: boolean): Promise<void> {
  await requestJson<unknown>(`/api/favoriter/${encodeURIComponent(userId)}`, { method: favorit ? "PUT" : "DELETE" });
}

export async function getPlayerProfile(userId: string): Promise<PlayerProfile> {
  return requestJson<PlayerProfile>(`/api/users/${userId}/profile`, { method: "GET" });
}

export async function findTradersForCard(cardId: string): Promise<{ cardId: string; traders: MarketTraderForCard[] }> {
  return requestJson<{ cardId: string; traders: MarketTraderForCard[] }>(
    `/api/market/card/${encodeURIComponent(cardId)}`,
    { method: "GET" },
  );
}

export async function fetchTradeMatches(): Promise<{ matches: TradeMatch[] }> {
  return requestJson<{ matches: TradeMatch[] }>("/api/market/matches", { method: "GET" });
}

export async function fetchIncomingTradeCount(): Promise<{ count: number }> {
  return requestJson<{ count: number }>("/api/trade/incoming-count", { method: "GET" });
}

export async function fetchChests(): Promise<ChestsResponse> {
  return requestJson<ChestsResponse>("/api/game/chests", { method: "GET" });
}

export async function buyChest(type: ChestType): Promise<ChestsMutationResponse> {
  return requestJson<ChestsMutationResponse>("/api/game/chests/buy", {
    method: "POST",
    body: JSON.stringify({ type }),
  });
}

/** Buy the permanent dedicated slot for one chest type. */
export async function buyChestSlot(type: ChestType): Promise<ChestsMutationResponse> {
  return requestJson<ChestsMutationResponse>("/api/game/chests/buy-slot", {
    method: "POST",
    body: JSON.stringify({ type }),
  });
}

export async function collectChest(chestId: string): Promise<CollectChestResponse> {
  return requestJson<CollectChestResponse>(`/api/game/chests/${chestId}/collect`, { method: "POST" });
}


export async function fetchAnnouncements(): Promise<AnnouncementsResponse> {
  return requestJson<AnnouncementsResponse>("/api/announcements", { method: "GET" });
}

export async function fetchAnnouncementBanner(): Promise<AnnouncementBanner | null> {
  const res = await requestJson<{ banner: AnnouncementBanner | null }>("/api/announcements/banner", { method: "GET" });
  return res.banner;
}

export async function dismissAnnouncementBanner(announcementId: string): Promise<void> {
  await requestJson<unknown>(`/api/announcements/${announcementId}/banner/dismiss`, { method: "POST" });
}

export async function markAnnouncementsSeen(): Promise<void> {
  await requestJson<unknown>("/api/announcements/seen", { method: "POST" });
}
export async function fetchCollectionProgress(collectionId?: string): Promise<CollectionProgress> {
  const q = collectionId ? `?collectionId=${encodeURIComponent(collectionId)}` : "";
  return requestJson<CollectionProgress>(`/api/game/collection-progress${q}`, { method: "GET" });
}

export async function fetchTrophies(): Promise<Trophy[]> {
  return requestJson<Trophy[]>("/api/game/trophies", { method: "GET" });
}

export async function fetchWaiting(): Promise<WaitingResponse> {
  return requestJson<WaitingResponse>("/api/game/waiting", { method: "GET" });
}

export async function fetchStarter(): Promise<StarterResponse> {
  return requestJson<StarterResponse>("/api/game/starter", { method: "GET" });
}

export async function claimStarterPack(): Promise<BuyPackResponse> {
  return requestJson<BuyPackResponse>("/api/game/starter/free-pack/claim", { method: "POST" });
}

export async function fetchComeback(): Promise<{ summary: ComebackSummary | null }> {
  return requestJson<{ summary: ComebackSummary | null }>("/api/game/comeback", { method: "GET" });
}

export async function markComebackSummarySeen(): Promise<void> {
  await requestJson<unknown>("/api/game/comeback/summary-seen", { method: "POST" });
}

export async function fetchWhatsNew(): Promise<{ sheet: WhatsNewSheet | null }> {
  return requestJson<{ sheet: WhatsNewSheet | null }>("/api/game/whats-new", { method: "GET" });
}

export async function markWhatsNewSeen(): Promise<void> {
  await requestJson<unknown>("/api/game/whats-new/seen", { method: "POST" });
}

export async function claimComebackGift(): Promise<void> {
  await requestJson<unknown>("/api/game/comeback/gift/claim", { method: "POST" });
}

export async function claimStarterStep(stepId: string): Promise<void> {
  await requestJson<unknown>(`/api/game/starter/${stepId}/claim`, { method: "POST" });
}

/** Tells the server the player opened Samling (a Starter step). */
export async function markCollectionViewed(): Promise<void> {
  await requestJson<unknown>("/api/game/starter/collection-viewed", { method: "POST" });
}

export async function fetchJulkalender(): Promise<JulkalenderResponse> {
  return requestJson<JulkalenderResponse>("/api/game/julkalender", { method: "GET" });
}

export async function openLucka(day: number): Promise<OpenLuckaResponse> {
  return requestJson<OpenLuckaResponse>(`/api/game/julkalender/${day}/open`, { method: "POST" });
}

/** Opens the Chest or Pack a Lucka gave. */
export async function claimLucka(year: number, day: number): Promise<ClaimLuckaResponse> {
  return requestJson<ClaimLuckaResponse>(`/api/game/julkalender/${year}/${day}/claim`, { method: "POST" });
}
