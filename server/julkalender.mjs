// The Julkalender (GLOSSARY): 24 Luckor, one per day 1–24 December, configured
// per year in game-content.json "julkalender". Pure helpers only: the routes
// that open Luckor live in app.mjs, next to the Chest and Pack code they reuse.
//
// Config shape:
//   { year: 2026, collectionId: "jul2026",
//     luckor: [{ day: 1, reward: { type: "diamonds", amount: 100 } },
//              { day: 2, reward: { type: "chest", chestType: "bronze" } },
//              { day: 6, reward: { type: "pack", collectionId: "jul2026" } },
//              { day: 24, reward: { type: "julkort", cardId: "jul2026-julkort", missedDiamonds: 250 } }, ...] }
//
// The Julkort only goes to a player who opened every earlier Lucka; anyone who
// missed one gets missedDiamonds from Lucka 24 instead.

export const LUCKA_COUNT = 24;
export const CHEST_REWARD_TYPES = ["bronze", "silver", "gold"];

/** The Stockholm date (YYYY-MM-DD) of a Lucka. */
export function luckaDate(year, day) {
  return `${year}-12-${String(day).padStart(2, "0")}`;
}

/** The Lucka day (1–24) a Stockholm date falls on in this calendar, or null. */
export function luckaDayOn(year, dateIso) {
  for (let day = 1; day <= LUCKA_COUNT; day++) if (luckaDate(year, day) === dateIso) return day;
  return null;
}

/**
 * Everything wrong with a calendar config, checked against the loaded catalog.
 * An empty list means it is ready. The server logs these at start-up (it does
 * not refuse to start), and a test fails on them so they are caught before
 * 1 December.
 */
export function julkalenderProblems(config, { cardById, collectionsMap }) {
  if (!config) return [];
  const problems = [];
  if (!Number.isInteger(config.year)) problems.push("julkalender.year saknas.");
  if (!collectionsMap.has(config.collectionId)) {
    problems.push(`Kollektionen "${config.collectionId}" finns inte (eller har inga kort än).`);
  }
  const days = new Set();
  for (const lucka of config.luckor ?? []) {
    const { day, reward } = lucka;
    if (!Number.isInteger(day) || day < 1 || day > LUCKA_COUNT) { problems.push(`Ogiltig lucka: ${day}.`); continue; }
    if (days.has(day)) problems.push(`Lucka ${day} finns två gånger.`);
    days.add(day);
    const where = `Lucka ${day}`;
    switch (reward?.type) {
      case "diamonds":
        if (!Number.isInteger(reward.amount) || reward.amount <= 0) problems.push(`${where}: ogiltigt antal diamanter.`);
        break;
      case "chest":
        if (!CHEST_REWARD_TYPES.includes(reward.chestType)) problems.push(`${where}: okänd kista "${reward.chestType}".`);
        break;
      case "pack":
        if (!collectionsMap.get(reward.collectionId)?.pack) problems.push(`${where}: packet "${reward.collectionId}" finns inte.`);
        break;
      case "julkort": {
        const card = cardById.get(reward.cardId);
        if (!card) problems.push(`${where}: Julkortet "${reward.cardId}" finns inte.`);
        else if (card.rarity !== "julkort") problems.push(`${where}: "${reward.cardId}" har inte rariteten julkort.`);
        else if (card.collectionId !== config.collectionId) problems.push(`${where}: Julkortet tillhör inte ${config.collectionId}.`);
        if (!Number.isInteger(reward.missedDiamonds) || reward.missedDiamonds <= 0) problems.push(`${where}: ogiltigt antal diamanter för den som missat en lucka.`);
        break;
      }
      default:
        problems.push(`${where}: okänd belöning "${reward?.type}".`);
    }
  }
  for (let day = 1; day <= LUCKA_COUNT; day++) if (!days.has(day)) problems.push(`Lucka ${day} saknas.`);
  return problems;
}
