import type { DanceCard } from "../types/danceCard";
import type { Duelligan, DuellOverview, DuellView, OpenUtmaning } from "../types/duell";
import { fetchGameState, requestJson } from "./gameApi";

const post = <T,>(path: string, body?: unknown) =>
  requestJson<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Re-reads the balance so the header shows held and paid-out Diamonds (Duell responses carry no GameState). */
const thenRefreshBalance = async <T,>(result: Promise<T>): Promise<T> => {
  const value = await result;
  void fetchGameState().catch(() => {});
  return value;
};

export const fetchDuellOverview = () => requestJson<DuellOverview>("/api/duell", { method: "GET" });
export const fetchDuellBadge = () => requestJson<{ count: number }>("/api/duell/badge", { method: "GET" });
export const fetchDuell = (id: string) => requestJson<DuellView>(`/api/duell/${id}`, { method: "GET" });

export const sendUtmaning = (opponentUserId: string, insats: number) =>
  thenRefreshBalance(post<{ duellId: string }>("/api/duell/challenges", { opponentUserId, insats }));

export const answerUtmaning = (id: string, verb: "accept" | "decline" | "cancel") =>
  thenRefreshBalance(post<{ duell: DuellView }>(`/api/duell/challenges/${id}/${verb}`));

export const startBotduell = () =>
  thenRefreshBalance(post<{ duellId: string }>("/api/duell/botduell"));

export const playSpelkort = (id: string, spelkort: number) =>
  thenRefreshBalance(post<DuellView>(`/api/duell/${id}/play`, { spelkort }));

export type Lineup = { cards: (string | null)[]; complete: boolean };
export const fetchLineup = () => requestJson<Lineup>("/api/duell/lineup", { method: "GET" });
/** Put a Card in a slot (1-5); a Card already in another slot swaps places with it. */
export const setLineupSlot = (slot: number, cardId: string) =>
  requestJson<Lineup>(`/api/duell/lineup/${slot}`, { method: "PUT", body: JSON.stringify({ cardId }) });

export const fetchDuelligan = () => requestJson<Duelligan>("/api/duell/duelligan", { method: "GET" });

export const fetchOpenUtmaningar = (sort: "insats" | "date") =>
  requestJson<{ open: OpenUtmaning[] }>(`/api/duell/open?sort=${sort}`, { method: "GET" }).then((r) => r.open);
export const publishOpenUtmaning = (insats: number) =>
  thenRefreshBalance(post<{ duellId: string }>("/api/duell/open", { insats }));
export const takeOpenUtmaning = (id: string) =>
  thenRefreshBalance(post<{ duell: DuellView }>(`/api/duell/open/${id}/take`));

export const collectDuelligan = (prizeId: string) =>
  thenRefreshBalance(post<{ diamondsAwarded: number; chest: { diamonds: number; cards: DanceCard[] } | null }>(
    `/api/duell/prizes/${prizeId}/collect`));

export const openDuelligan = (prizeId: string, collectionId: string) =>
  thenRefreshBalance(post<{ cards: DanceCard[] }>(`/api/duell/prizes/${prizeId}/packs`, { collectionId }));
