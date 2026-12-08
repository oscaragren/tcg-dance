import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CardThumb } from "../../components/web/CardThumb";
import type { AuthUser } from "../../types/auth";
import type { DuellView } from "../../types/duell";
import { fetchDuell, playSpelkort } from "../../utils/duellApi";
import { cardById, errorMessage } from "../../utils/duellHelpers";

const POLL_MS = 15_000;

/** A resolved round plays out in three steps before the next Poängkort is shown. */
const REVEAL_STEPS = [["show", 900], ["award", 1800], ["clear", 450]] as const;
type RevealPhase = (typeof REVEAL_STEPS)[number][0];

/**
 * The latest round not yet shown to this player, and the step its animation is at. What has been
 * seen is remembered, so a round the opponent finished while you were away still plays out.
 */
function useReveal(id: string, resolved: number | null) {
  const key = `duell-seen:${id}`;
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(key) ?? 0));
  const [phase, setPhase] = useState<RevealPhase>("show");
  const pending = resolved !== null && resolved > seen;

  useEffect(() => {
    if (!pending) return;
    let at = 0;
    const timers = REVEAL_STEPS.map(([step, ms]) => {
      const timer = setTimeout(() => setPhase(step), at);
      at += ms;
      return timer;
    });
    timers.push(setTimeout(() => {
      localStorage.setItem(key, String(resolved));
      setSeen(resolved);
      setPhase("show");
    }, at));
    return () => timers.forEach(clearTimeout);
  }, [key, pending, resolved]);

  return pending ? phase : null;
}

/** The face-down Spelkort of an opponent who has locked in. */
const FaceDown = () => (
  <span className="duell-pop flex aspect-[4/5] w-full items-center justify-center rounded-[10px] border-2 border-accent bg-raised font-display text-3xl font-bold text-accent" aria-label="Motståndaren har valt">?</span>
);

const EmptySpot = () => <span className="block aspect-[4/5] w-full rounded-[10px] border-2 border-dashed border-hairline-strong" />;

/**
 * A Spelkort template: a vertical strength gauge down the left edge, the Card as a skin and a number plate under it.
 * An empty slot, a hidden Card or a Card that left shows a plain numbered face.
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
  return <DuellStage key={id} id={id} currentUser={currentUser} />;
}

function DuellStage({ id, currentUser }: { id: string; currentUser: AuthUser | null }) {
  const [view, setView] = useState<DuellView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(() => {
    fetchDuell(id).then(setView).catch((e) => setError(errorMessage(e, "Kunde inte ladda Duellen.")));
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
    catch (e) { setError(errorMessage(e, "Kunde inte spela Spelkortet.")); load(); }
  }

  const reveal = useReveal(id, view ? view.rounds.length : null);
  // "Lås in" sits low on a phone, so bring the field back into view to watch the round play out.
  const field = useRef<HTMLDivElement>(null);
  const revealingNow = reveal !== null;
  useEffect(() => {
    if (revealingNow) field.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [revealingNow]);

  if (!currentUser) return null;
  if (!view) return <main className="mx-auto max-w-md px-4 py-6">{error ?? "Laddar..."}</main>;

  const active = view.status === "active";
  const resolved = view.rounds.length;
  const last = view.rounds[resolved - 1];
  /** The round being played out right now, if any. */
  const revealing = reveal ? last : undefined;
  const awarded = reveal !== "show";
  // Until the points are awarded, the track and the score bar must not give the winner away.
  const pointsIn = (who: "you" | "opponent") => view.score[who] - (revealing && !awarded && revealing.winner === who ? revealing.poangkort : 0);
  const score = { you: pointsIn("you"), opponent: pointsIn("opponent") };
  const total = Math.max(1, score.you + score.opponent);
  const currentIdx = view.round !== null ? view.round - 1 : -1;
  const canPlay = active && !view.youPlayed;
  // Your locked-in Spelkort is the used one that no resolved round has shown yet.
  const locked = view.youPlayed ? view.yourHand.find((c) => c.used && !view.rounds.some((r) => r.you === c.rank)) : undefined;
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
          const r = i === resolved - 1 && revealing && !awarded ? undefined : view.rounds[i];
          const isNow = revealing ? i === resolved - 1 && !awarded : active && i === currentIdx;
          const value = view.rounds[i] ? String(view.rounds[i].poangkort) : !revealing && i === currentIdx && view.poangkort !== null ? String(view.poangkort) : "?";
          const tone = !r ? "bg-surface" : r.winner === "you" ? "bg-success text-black" : r.winner === "opponent" ? "bg-danger text-black" : "bg-raised text-secondary";
          const outcome = r ? (r.winner === "you" ? "du vann" : r.winner === "opponent" ? "motståndaren vann" : "lika") : isNow ? "spelas nu" : "inte spelad";
          return (
            <li key={i} aria-label={`Runda ${i + 1}: ${value} poäng, ${outcome}`} className={`flex flex-1 flex-col items-center rounded-xl py-3 transition-colors duration-500 ${tone} ${isNow ? "ring-2 ring-accent" : ""}`}>
              <b className="font-display text-xl">{value}</b>
            </li>
          );
        })}
      </ol>

      <div aria-label={`Poäng ${score.you} mot ${score.opponent}`}>
        <div className="mb-1 flex justify-between text-xs"><b>Du {score.you}</b><b>{view.opponent.username} {score.opponent}</b></div>
        <div className="flex h-3 overflow-hidden rounded-full bg-black/50">
          <div className="bg-success transition-all duration-500" style={{ width: `${(score.you / total) * 100}%` }} />
          <div className="bg-danger transition-all duration-500" style={{ width: `${(score.opponent / total) * 100}%` }} />
        </div>
      </div>

      {view.status === "cancelled_by_admin" && (
        <div className="rounded-xl border bg-surface p-4 text-center" role="status">
          <p className="font-display text-lg font-bold">Duellen avbröts av en admin.</p>
          <p className="text-secondary">Båda insatserna är tillbaka.</p>
        </div>
      )}
      {view.result && !revealing && (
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
      <div ref={field} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-3xl bg-surface p-4">
        {(["you", "middle", "opponent"] as const).map((side) => {
          if (side === "middle") {
            const value = revealing ? revealing.poangkort : active ? view.poangkort : null;
            return (
              <div key={side} className="min-w-14 text-center" aria-live="polite">
                {/* Keyed by round, so each new Poängkort flips in. */}
                <div key={revealing ? revealing.round : view.round ?? "end"} className="duell-flip font-display text-4xl font-extrabold text-accent" aria-label={value !== null ? `Poängkort ${value}` : undefined}>
                  {value ?? (view.result ? "SLUT" : "–")}
                </div>
                <div className="text-[10px] text-secondary">
                  {revealing && awarded ? (revealing.winner === null ? "Lika!" : "poäng") : value !== null ? "poäng" : ""}
                </div>
              </div>
            );
          }
          const winner = revealing && awarded ? revealing.winner : undefined;
          const won = winner === side;
          const lost = !!winner && !won;
          const glow = won ? (side === "you" ? "var(--color-success)" : "var(--color-danger)") : undefined;
          return (
            <div key={side} className="relative mx-auto w-24">
              <div
                className={`rounded-xl p-1 transition-all duration-500 ${reveal === "clear" ? "duell-leave" : ""}`}
                style={{ transform: won ? "scale(1.12)" : lost ? "scale(.92)" : undefined, opacity: lost ? 0.4 : 1, boxShadow: glow ? `0 0 0 3px ${glow}, 0 0 28px ${glow}` : undefined }}
              >
                {revealing ? (
                  <span key={revealing.round} className="duell-pop block">
                    <Plate
                      rank={revealing[side]}
                      card={side === "you" ? revealing.youCard : revealing.opponentCard}
                      width={88}
                      label={`${side === "you" ? "Ditt" : "Motståndarens"} Spelkort ${revealing[side]}`}
                    />
                  </span>
                ) : side === "you" && locked ? (
                  <Plate rank={locked.rank} card={locked.card} width={88} label={`Ditt Spelkort ${locked.rank}`} />
                ) : side === "opponent" && active && view.opponentPlayed ? (
                  <FaceDown />
                ) : (
                  <EmptySpot />
                )}
              </div>
              {won && reveal === "award" && revealing && (
                <span className="duell-float pointer-events-none absolute inset-x-0 -top-3 text-center font-display text-3xl font-extrabold" style={{ color: glow, textShadow: "0 2px 8px #000" }}>
                  +{revealing.poangkort}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-secondary">
        {revealing ? "\u00a0" : last ? `Förra rundan: ${last.you} mot ${last.opponent}` : "Inga rundor spelade än"}
        {!revealing && active && view.deadline && <> · <span aria-label="Tid kvar">{timeLeft(view.deadline, now)}</span></>}
      </p>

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
              onClick={canPlay && !revealing && !c.used ? () => setSelected(selected === c.rank ? null : c.rank) : undefined}
              label={`Dina Spelkort ${c.rank}${c.used ? " (spelat)" : ""}`}
            />
          ))}
        </div>
      </section>
      {active && (
        <>
          <p className="text-center text-sm text-secondary">{revealing ? "\u00a0" : status}</p>
          {canPlay && (
            <button type="button" disabled={selected === null || !!revealing} onClick={confirm} className="rounded-2xl bg-accent py-3 text-lg font-bold text-on-accent disabled:opacity-40">
              {selected !== null ? `Lås in Spelkort ${selected}` : "Välj Spelkort"}
            </button>
          )}
        </>
      )}
    </main>
  );
}
