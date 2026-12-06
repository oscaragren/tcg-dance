import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CardThumb } from "../../components/web/CardThumb";
import { cards } from "../../data/cards";
import type { AuthUser } from "../../types/auth";
import type { DuellView } from "../../types/duell";
import { fetchDuell, playSpelkort } from "../../utils/duellApi";

const POLL_MS = 15_000;
const cardById = new Map(cards.map((c) => [c.id, c]));

/**
 * A Spelkort template: a vertical strength gauge down the left edge, the Card as a skin and a number plate under it.
 * An empty slot, a hidden Card or a Card that left shows a plain "?"-less numbered face.
 */
function Plate({ rank, card, width, used, active, onClick, label }: {
  rank: number; card: { id: string } | null; width: number; used?: boolean; active?: boolean; onClick?: () => void; label: string;
}) {
  const full = card ? cardById.get(card.id) : undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={label}
      aria-pressed={onClick ? !!active : undefined}
      className="flex shrink-0 flex-col items-stretch transition-all duration-200"
      style={{ width, opacity: used ? 0.3 : 1, transform: active ? "translateY(-10px)" : undefined }}
    >
      <span className="flex">
        <span className="mr-1 flex w-1.5 flex-col-reverse gap-px overflow-hidden rounded-full bg-black/50" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((i) => <i key={i} className="flex-1" style={{ background: i <= rank ? `hsl(${40 - rank * 7} 90% 55%)` : "transparent" }} />)}
        </span>
        <span className="flex-1">
          {full
            ? <CardThumb card={full} copies={1} showName={false} />
            : <span className="flex aspect-[4/5] items-center justify-center rounded-[10px] border-2 border-hairline-strong bg-raised text-xl font-bold text-secondary">{rank}</span>}
        </span>
      </span>
      <span
        className="mt-1 rounded-md py-0.5 text-center text-[11px] font-extrabold tracking-wide"
        style={{ background: active ? "var(--color-accent)" : "var(--color-raised)", color: active ? "var(--color-on-accent)" : "var(--color-text)" }}
      >{rank}</span>
    </button>
  );
}

/** "23 t 12 min" until `iso`; re-rendered every 30 s by the caller's tick. */
function timeLeft(iso: string, now: number) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return "Tiden är ute";
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)} t ${minutes % 60} min kvar`;
}

export function DuellGamePage({ currentUser }: { currentUser: AuthUser | null }) {
  const { id = "" } = useParams();
  const [view, setView] = useState<DuellView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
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
  const total = Math.max(1, view.score.you + view.score.opponent);
  const last = view.rounds[view.rounds.length - 1];
  const currentIdx = view.round !== null ? view.round - 1 : -1;
  const canPlay = active && !view.youPlayed;
  const confirm = async () => {
    if (selected === null) return;
    const rank = selected;
    setSelected(null);
    await play(rank);
  };
  const status = view.youPlayed ? "Du har spelat. Väntar på motståndaren." : view.opponentPlayed ? "Motståndaren har spelat. Din tur." : "Välj ett Spelkort.";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-32 pt-3">
      <Link to="/duell" className="text-sm text-secondary hover:text-text">← Duell</Link>
      <header>
        <h1 className="font-display text-xl font-bold">{view.you.username} mot {view.opponent.username}</h1>
        <p className="text-sm text-secondary">Insats {view.insats} 💎</p>
      </header>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <ol className="flex items-center gap-1" aria-label="Poängkort">
        {[0, 1, 2, 3, 4].map((i) => {
          const r = view.rounds[i];
          const isNow = active && i === currentIdx;
          const value = r ? String(r.poangkort) : isNow && view.poangkort !== null ? String(view.poangkort) : "?";
          const who = r ? (r.winner === "you" ? "Du" : r.winner === "opponent" ? "Dem" : "Lika") : isNow ? "NU" : "·";
          return (
            <li key={i} className={`flex flex-1 flex-col items-center rounded-xl py-2 ${isNow ? "bg-accent text-on-accent" : "bg-surface"}`}>
              <b className="font-display text-xl">{value}</b>
              <span className="text-[10px]">{who}</span>
            </li>
          );
        })}
      </ol>

      <div aria-label={`Poäng ${view.score.you} mot ${view.score.opponent}`}>
        <div className="mb-1 flex justify-between text-xs"><b>Du {view.score.you}</b><b>{view.opponent.username} {view.score.opponent}</b></div>
        <div className="flex h-3 overflow-hidden rounded-full bg-black/50">
          <div className="bg-success transition-all duration-500" style={{ width: `${(view.score.you / total) * 100}%` }} />
          <div className="bg-danger transition-all duration-500" style={{ width: `${(view.score.opponent / total) * 100}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-3xl bg-surface p-4">
        <div className="mx-auto w-24">
          {last
            ? <Plate rank={last.you} card={last.youCard} width={96} label={`Din senaste: Spelkort ${last.you}`} />
            : <span className="block aspect-[4/5] rounded-[10px] border-2 border-dashed border-hairline-strong" />}
        </div>
        <div className="text-center">
          <div className="font-display text-4xl font-extrabold text-accent" aria-label={view.poangkort !== null ? `Poängkort ${view.poangkort}` : undefined}>
            {active && view.poangkort !== null ? view.poangkort : view.result ? "SLUT" : "–"}
          </div>
          <div className="text-[10px] text-secondary">{active ? "poäng" : ""}</div>
        </div>
        <div className="mx-auto w-24">
          {last
            ? <Plate rank={last.opponent} card={last.opponentCard} width={96} label={`Motståndarens senaste: Spelkort ${last.opponent}`} />
            : <span className="block aspect-[4/5] rounded-[10px] border-2 border-dashed border-hairline-strong" />}
        </div>
      </div>
      <p className="text-center text-xs text-secondary">
        {last ? `Förra rundan: ${last.you} mot ${last.opponent}` : "Inga rundor spelade än"}
        {active && view.deadline && <> · <span aria-label="Tid kvar">{timeLeft(view.deadline, now)}</span></>}
      </p>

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

      <section>
        <h2 className="mb-2 text-xs font-bold tracking-widest text-secondary">{view.opponent.username.toUpperCase()}S LINEUP</h2>
        <div className="flex justify-between">
          {view.opponentHand.map((c) => (
            <Plate key={c.rank} rank={c.rank} card={c.card} width={56} used={c.used} label={`${view.opponent.username} Spelkort ${c.rank}${c.used ? " (spelat)" : ""}`} />
          ))}
        </div>
      </section>
      <section>
        <h2 className="mb-2 text-xs font-bold tracking-widest text-secondary">DIN LINEUP</h2>
        <div className="flex justify-between">
          {view.yourHand.map((c) => (
            <Plate
              key={c.rank}
              rank={c.rank}
              card={c.card}
              width={56}
              used={c.used}
              active={selected === c.rank}
              onClick={canPlay && !c.used ? () => setSelected(selected === c.rank ? null : c.rank) : undefined}
              label={`Dina Spelkort ${c.rank}${c.used ? " (spelat)" : ""}`}
            />
          ))}
        </div>
      </section>
      {active && (
        <>
          <p className="text-center text-sm text-secondary">{status}</p>
          {canPlay && (
            <button type="button" disabled={selected === null} onClick={confirm} className="rounded-2xl bg-accent py-3 text-lg font-bold text-on-accent disabled:opacity-40">
              {selected !== null ? `Lås in Spelkort ${selected}` : "Välj Spelkort"}
            </button>
          )}
        </>
      )}
    </main>
  );
}
