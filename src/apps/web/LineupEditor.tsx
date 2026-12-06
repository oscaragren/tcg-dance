import { useEffect, useMemo, useState } from "react";
import { CardPlaceholder } from "../../components/web/CardPlaceholder";
import { cards } from "../../data/cards";
import { fetchLineup, setLineupSlot, type Lineup } from "../../utils/duellApi";
import { fetchGameState } from "../../utils/gameApi";

const SLOTS = [1, 2, 3, 4, 5];
const cardById = new Map(cards.map((c) => [c.id, c]));

/**
 * Edit the Lineup: five numbered Spelkort (1 weakest, 5 strongest), each with one
 * of the player's own Cards. Pick a slot, then a Card from the Collection; a Card
 * already in another slot swaps places with the picked slot.
 */
export function LineupEditor({ onChange }: { onChange?: (lineup: Lineup) => void } = {}) {
  const [lineup, setLineup] = useState<Lineup | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchLineup().then(setLineup).catch(() => setError("Kunde inte ladda din Lineup."));
    fetchGameState().then((s) => setOwned([...new Set(s.ownedCardIds)])).catch(() => {});
  }, []);

  const pickable = useMemo(() => owned.flatMap((id) => cardById.get(id) ?? []), [owned]);

  async function pick(cardId: string) {
    if (slot === null) return;
    setError(null);
    try {
      const next = await setLineupSlot(slot, cardId);
      setLineup(next);
      onChange?.(next);
      setSlot(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte ändra Lineup.");
    }
  }

  if (!lineup) return <p className="mx-4 text-sm text-secondary">{error ?? "Laddar..."}</p>;

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-surface p-4">
      {owned.length < 5 && !lineup.complete && (
        <p className="text-sm text-secondary">Du behöver fem olika kort för att få en Lineup ({owned.length}/5).</p>
      )}
      {!lineup.complete && owned.length >= 5 && <p className="text-sm text-secondary">Fyll din Lineup: välj en plats och sedan ett kort.</p>}
      <ol className="grid grid-cols-5 gap-2">
        {SLOTS.map((n) => {
          const card = cardById.get(lineup.cards[n - 1] ?? "");
          return (
            <li key={n}>
              <button
                type="button"
                onClick={() => setSlot(slot === n ? null : n)}
                aria-pressed={slot === n}
                className={`flex w-full flex-col items-center gap-1 rounded-lg border p-1 ${slot === n ? "border-primary ring-2 ring-primary" : "border-hairline-strong"}`}
              >
                <span className="flex min-h-16 items-center">
                  {card
                    ? <CardPlaceholder rarity={card.rarity} size="small" name={card.name} designKey={card.designKey} showCaption={false} disableLightbox />
                    : <span className="text-xs text-secondary">Tom</span>}
                </span>
                <span className="font-display text-sm font-bold">{n}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-secondary">1 är svagast, 5 starkast. Kortets sällsynthet spelar ingen roll, och du kan aldrig förlora ett kort i en Duell.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {slot !== null && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Välj kort för plats {slot}</p>
          <ul className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto">
            {pickable.map((card) => (
              <li key={card.id}>
                <button type="button" onClick={() => pick(card.id)} className="w-full rounded-lg border border-hairline-strong p-1">
                  <CardPlaceholder rarity={card.rarity} size="small" name={card.name} designKey={card.designKey} showCaption={false} disableLightbox />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
