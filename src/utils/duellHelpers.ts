import { cards } from "../data/cards";

/** Cards by id, shared by the Duell screens. */
export const cardById = new Map(cards.map((c) => [c.id, c]));

/** The message of a thrown error, or `fallback` when it is not an Error. */
export const errorMessage = (e: unknown, fallback = "Något gick fel.") => (e instanceof Error ? e.message : fallback);
