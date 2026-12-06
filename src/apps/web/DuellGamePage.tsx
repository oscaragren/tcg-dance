import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CardPlaceholder } from "../../components/web/CardPlaceholder";
import { cards } from "../../data/cards";
import type { AuthUser } from "../../types/auth";
import type { DuellView, HandCard } from "../../types/duell";
import { fetchDuell, playSpelkort } from "../../utils/duellApi";

const POLL_MS = 15_000;
const cardById = new Map(cards.map((c) => [c.id, c]));

/** The Card inside a Spelkort; an empty slot or a hidden one is just the number. */
function SpelkortFace({ rank, card }: { rank: number; card: { id: string } | null }) {
  const full = card ? cardById.get(card.id) : undefined;
  return (
    <span className="flex flex-col items-center">
      {full && <CardPlaceholder rarity={full.rarity} size="small" name={full.name} designKey={full.designKey} showCaption={false} disableLightbox />}
      <span className="text-xl font-bold">{rank}</span>
    </span>
  );
}


/** "23 t 12 min" until `iso`; re-rendered every 30 s by the caller's tick. */
function timeLeft(iso: string, now: number) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return "Tiden är ute";
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)} t ${minutes % 60} min kvar`;
}

function Hand({ title, hand, onPlay, disabled }: { title: string; hand: HandCard[]; onPlay?: (rank: number) => void; disabled?: boolean }) {
  return (
    <div>
      <h3 className="mb-1 text-sm text-secondary">{title}</h3>
      <ul className="flex gap-2">
        {hand.map((c) => (
          <li key={c.rank}>
            <button
              type="button"
              disabled={!onPlay || disabled || c.used}
              onClick={() => onPlay?.(c.rank)}
              aria-label={`${title} ${c.rank}${c.used ? " (spelat)" : ""}`}
              className={`flex min-h-16 w-14 items-center justify-center rounded-lg border bg-surface text-xl font-bold ${c.used ? "text-secondary line-through opacity-50" : ""} ${onPlay && !disabled && !c.used ? "hover:border-accent" : ""}`}
            >
              <SpelkortFace rank={c.rank} card={c.card} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DuellGamePage({ currentUser }: { currentUser: AuthUser | null }) {
  const { id = "" } = useParams();
  const [view, setView] = useState<DuellView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(() => {
    fetchDuell(id).then(setView).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda Duellen."));
  }, [id]);

  useEffect(() => {
    if (!currentUser) return;
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [currentUser, load]);

  async function play(rank: number) {
    setError(null);
    try { setView(await playSpelkort(id, rank)); }
    catch (e) { setError(e instanceof Error ? e.message : "Kunde inte spela Spelkortet."); load(); }
  }

  if (!currentUser) return null;
  if (!view) return <main className="mx-auto max-w-md px-4 py-6">{error ?? "Laddar..."}</main>;

  const active = view.status === "active";
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-3">
      <Link to="/duell" className="text-sm text-secondary hover:text-text">← Duell</Link>
      <header>
        <h1 className="font-display text-xl font-bold">{view.you.username} mot {view.opponent.username}</h1>
        <p className="text-sm text-secondary">Insats {view.insats} 💎 · Poäng {view.score.you}–{view.score.opponent}</p>
      </header>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {active && view.poangkort !== null && (
        <div className="rounded-xl border bg-surface p-4 text-center">
          <p className="text-sm text-secondary">Runda {view.round} av 5 · Poängkort</p>
          <p className="font-display text-5xl font-bold" aria-label={`Poängkort ${view.poangkort}`}>{view.poangkort}</p>
          {view.deadline && <p className="mt-1 text-sm" aria-label="Tid kvar">{timeLeft(view.deadline, now)}</p>}
          <p className="mt-2 text-sm text-secondary">
            {view.youPlayed ? "Du har spelat. Väntar på motståndaren." : view.opponentPlayed ? "Motståndaren har spelat. Din tur." : "Välj ett Spelkort."}
          </p>
        </div>
      )}

      {view.status === "cancelled_by_admin" && (
        <div className="rounded-xl border bg-surface p-4 text-center" role="status">
          <p className="font-display text-lg font-bold">Duellen avbröts av en admin.</p>
          <p className="text-secondary">Båda insatserna är tillbaka.</p>
        </div>
      )}

      {view.result && (
        <div className="rounded-xl border bg-surface p-4 text-center" role="status">
          <p className="font-display text-lg font-bold">
            {view.result.outcome === "won" ? "Du vann!" : view.result.outcome === "lost" ? "Du förlorade." : "Oavgjort."}
          </p>
          <p className="text-secondary">
            {view.result.outcome === "draw" ? "Båda insatserna är tillbaka." : `${view.result.diamonds > 0 ? "+" : ""}${view.result.diamonds} 💎`}
          </p>
        </div>
      )}

      <Hand title="Dina Spelkort" hand={view.yourHand} onPlay={active ? play : undefined} disabled={view.youPlayed} />
      <Hand title={`${view.opponent.username}s Spelkort`} hand={view.opponentHand} />

      <section>
        <h2 className="mb-1 font-display text-lg font-bold">Rundor</h2>
        {view.rounds.length === 0 ? <p className="text-sm text-secondary">Inga rundor spelade än.</p> : (
          <ol className="divide-y overflow-hidden rounded-xl border bg-surface text-sm">
            {view.rounds.map((r) => (
              <li key={r.round} className="flex justify-between px-4 py-2">
                <span>Runda {r.round} · {r.poangkort} p</span>
                <span className="flex items-center gap-2"><SpelkortFace rank={r.you} card={r.youCard} /> mot <SpelkortFace rank={r.opponent} card={r.opponentCard} /> · {r.winner === "you" ? "Du" : r.winner === "opponent" ? view.opponent.username : "Ingen"}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
