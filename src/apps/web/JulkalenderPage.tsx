import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Button } from "../../components/shared/ui/button";
import { CardPlaceholder } from "../../components/web/CardPlaceholder";
import { ChestRewardModal } from "../../components/web/ChestRewardModal";
import { DiamondIcon } from "../../components/web/DiamondIcon";
import { PackOpeningModal } from "../../components/web/PackOpeningModal";
import type { AuthUser } from "../../types/auth";
import type { DanceCard } from "../../types/danceCard";
import type { JulkalenderResponse, Lucka, LuckaReward, OpenedLucka } from "../../types/game";
import { claimLucka, fetchJulkalender, openLucka } from "../../utils/gameApi";

// Luckor hang in a jumbled order, like a real advent calendar. Fixed, so a
// player's calendar looks the same every day.
const LAYOUT = [7, 15, 3, 22, 11, 1, 18, 9, 24, 5, 13, 20, 2, 16, 10, 23, 6, 14, 19, 4, 12, 21, 8, 17];
const DOOR_SWING_MS = 650;

// A light snowfall: positions and timings are fixed so it never jumps between renders.
const SNOW = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  size: `${0.6 + ((i * 7) % 5) * 0.18}rem`,
  duration: `${9 + ((i * 5) % 7)}s`,
  delay: `-${(i * 13) % 11}s`,
}));

function rewardIcon(reward: LuckaReward) {
  if (reward.type === "diamonds") return "💎";
  if (reward.type === "chest") return "🎁";
  if (reward.type === "pack") return "🃏";
  return "❄";
}

function rewardShort(reward: LuckaReward) {
  if (reward.type === "diamonds") return `+${reward.amount}`;
  if (reward.type === "chest") return reward.label;
  if (reward.type === "pack") return reward.label;
  return "Julkort";
}

export function JulkalenderPage({ currentUser }: { currentUser: AuthUser | null }) {
  const [cal, setCal] = useState<JulkalenderResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<OpenedLucka | null>(null);
  const [chestResult, setChestResult] = useState<{ label: string; diamonds: number; cards: DanceCard[] } | null>(null);
  const [packResult, setPackResult] = useState<{ label: string; cards: DanceCard[] } | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    fetchJulkalender().then(setCal).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda julkalendern."));
  }, [currentUser]);

  const byDay = useMemo(() => new Map((cal?.luckor ?? []).map((l) => [l.day, l])), [cal]);
  const otherYears = (cal?.pending ?? []).filter((p) => p.year !== cal?.year);

  async function handleOpen(day: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setOpening(day);
    try {
      const [res] = await Promise.all([openLucka(day), new Promise((r) => setTimeout(r, DOOR_SWING_MS))]);
      setCal(res.julkalender);
      setReveal(res.lucka);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte öppna luckan.");
    } finally {
      setOpening(null);
      setBusy(false);
    }
  }

  async function handleClaim(lucka: OpenedLucka) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await claimLucka(lucka.year, lucka.day);
      setCal(res.julkalender);
      setReveal(null);
      if (lucka.reward.type === "chest") setChestResult({ label: lucka.reward.label, diamonds: res.diamondsAwarded, cards: res.cards });
      else if (lucka.reward.type === "pack") setPackResult({ label: lucka.reward.label, cards: res.cards });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Något gick fel.");
    } finally {
      setBusy(false);
    }
  }

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-center">
        <h1 className="font-sign text-3xl text-[color:var(--color-jul-gold)]">Julkalender</h1>
        <p className="mb-5 mt-2 text-secondary">Logga in för att öppna dagens lucka.</p>
        <Button asChild><Link to="/auth?tab=login">Logga in</Link></Button>
      </main>
    );
  }

  return (
    <main className="relative mx-auto flex max-w-3xl flex-col gap-4 overflow-hidden px-4 py-4">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {SNOW.map((f, i) => (
          <span key={i} className="snowflake" style={{ left: f.left, fontSize: f.size, animationDuration: f.duration, animationDelay: f.delay }}>❄</span>
        ))}
      </div>

      <header className="relative text-center">
        <p className="text-2xl" aria-hidden>🎄 ⭐ 🎄</p>
        <h1 className="font-sign text-4xl text-[color:var(--color-jul-gold)] drop-shadow">Julkalender {cal?.year ?? ""}</h1>
        <p className="mt-1 text-sm text-secondary">
          En lucka om dagen fram till julafton. Öppna dagens lucka innan midnatt, annars är den borta.
        </p>
        {cal?.preview && (
          <p className="jul-pop mt-3 inline-block rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-[color:var(--color-jul-gold)]">
            Första luckan öppnas i natt vid midnatt!
          </p>
        )}
        {cal?.year != null && (
          <div className="jul-pop relative mx-auto mt-3 max-w-md rounded-xl border border-[color:var(--color-jul-gold)] bg-surface px-4 py-2.5 text-sm">
            <p className="font-semibold text-[color:var(--color-jul-gold)]">
              ❄ Öppna varje lucka för att få ett unikt Julkort på julafton!
            </p>
            {cal.julkortInReach ? (
              <p className="mt-0.5 text-secondary">Bara du som öppnar alla 24 luckor får kortet, så missa ingen dag.</p>
            ) : (
              <p className="mt-0.5 text-secondary">
                Du har missat en lucka, så Julkortet går inte att få i år. På julafton får du
                {cal.missedJulkortDiamonds ? <> {cal.missedJulkortDiamonds} <DiamondIcon /></> : " diamanter"} i stället.
              </p>
            )}
          </div>
        )}
      </header>

      {error && <p className="relative rounded-lg bg-surface px-3 py-2 text-center text-sm text-danger">{error}</p>}

      {!cal ? (
        <p className="relative text-center text-secondary">{error ? "" : "Laddar julkalendern…"}</p>
      ) : (
        <>
          {cal.luckor.length > 0 && (
            <section
              aria-label="Luckor"
              className="relative grid grid-cols-4 gap-2.5 rounded-2xl border border-hairline-strong bg-surface/80 p-3 backdrop-blur-sm sm:grid-cols-6 sm:gap-3 sm:p-4"
            >
              {LAYOUT.map((day, i) => {
                const lucka = byDay.get(day);
                return lucka ? (
                  <LuckaTile
                    key={day}
                    lucka={lucka}
                    green={i % 3 === 1}
                    opening={opening === day}
                    disabled={busy}
                    onOpen={() => void handleOpen(day)}
                    onShow={(l) => setReveal(l)}
                  />
                ) : null;
              })}
            </section>
          )}

          {otherYears.length > 0 && (
            <section aria-label="Kvar att öppna" className="relative rounded-xl border bg-surface p-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-tertiary">Kvar att öppna</h2>
              <ul className="mt-2 flex flex-col gap-2">
                {otherYears.map((l) => (
                  <li key={`${l.year}-${l.day}`} className="flex items-center justify-between gap-2 text-sm">
                    <span>{rewardIcon(l.reward)} {rewardShort(l.reward)} · lucka {l.day}, {l.year}</span>
                    <Button size="sm" disabled={busy} onClick={() => void handleClaim(l)}>Öppna</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="relative text-center text-xs text-tertiary">God jul önskar Peppelinos Bar 🎅</p>
        </>
      )}

      {reveal && (
        <LuckaReveal lucka={reveal} busy={busy} onClaim={() => void handleClaim(reveal)} onClose={() => setReveal(null)} />
      )}
      {chestResult && (
        <ChestRewardModal
          chestLabel={chestResult.label}
          diamondsAwarded={chestResult.diamonds}
          cards={chestResult.cards}
          onClose={() => setChestResult(null)}
        />
      )}
      {packResult && <PackOpeningModal packLabel={packResult.label} cards={packResult.cards} onClose={() => setPackResult(null)} />}
    </main>
  );
}

function LuckaTile({
  lucka, green, opening, disabled, onOpen, onShow,
}: {
  lucka: Lucka;
  green: boolean;
  opening: boolean;
  disabled: boolean;
  onOpen: () => void;
  onShow: (l: OpenedLucka) => void;
}) {
  const base = "lucka relative aspect-square w-full rounded-xl";
  const number = <span className="font-display text-2xl font-bold text-[color:var(--color-jul-gold)] drop-shadow sm:text-3xl">{lucka.day}</span>;

  if (lucka.status === "opened") {
    return (
      <button
        type="button"
        onClick={() => onShow(lucka)}
        aria-label={`Lucka ${lucka.day}: ${rewardShort(lucka.reward)}${lucka.claimed ? "" : ", inte öppnad än"}`}
        className={`${base} flex flex-col items-center justify-center gap-0.5 overflow-hidden border border-hairline-strong bg-raised p-1 text-center`}
      >
        <span className="absolute left-1.5 top-1 text-[10px] font-semibold text-tertiary">{lucka.day}</span>
        <span className="text-2xl" aria-hidden>{rewardIcon(lucka.reward)}</span>
        <span className="line-clamp-1 text-[11px] font-semibold leading-tight">
          {rewardShort(lucka.reward)}
          {lucka.reward.type === "diamonds" && <span className="text-diamonds"> <DiamondIcon /></span>}
        </span>
        {!lucka.claimed && <span className="rounded-full bg-accent px-2 text-[10px] font-bold text-accent-on">Öppna</span>}
      </button>
    );
  }

  if (lucka.status === "today") {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        aria-label={`Öppna lucka ${lucka.day}`}
        className={`${base} lucka-today bg-raised`}
      >
        <span className="absolute inset-0 flex items-center justify-center text-3xl" aria-hidden>✨</span>
        <span className={`lucka-door ${green ? "is-green" : ""} ${opening ? "is-opening" : ""} absolute inset-0 flex flex-col items-center justify-center rounded-xl`}>
          {number}
          <span className="text-[10px] font-bold uppercase tracking-wider text-text">Öppna!</span>
        </span>
      </button>
    );
  }

  const missed = lucka.status === "missed";
  return (
    <div
      aria-label={missed ? `Lucka ${lucka.day}: missad` : `Lucka ${lucka.day}: öppnas ${lucka.day} december`}
      role="img"
      className={`${base} ${missed ? "opacity-40 grayscale" : ""}`}
    >
      <span className={`lucka-door ${green ? "is-green" : ""} absolute inset-0 flex flex-col items-center justify-center rounded-xl border border-white/10`}>
        {number}
        {missed && <span className="text-[10px] font-semibold uppercase tracking-wider text-text/80">Missad</span>}
      </span>
    </div>
  );
}

function LuckaReveal({ lucka, busy, onClaim, onClose }: { lucka: OpenedLucka; busy: boolean; onClaim: () => void; onClose: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", handler); };
  }, [onClose]);

  const { reward } = lucka;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="lucka-title">
      <div className="jul-pop flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl border border-hairline-strong bg-surface p-6 text-center shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-tertiary">Lucka {lucka.day}</p>

        {reward.type === "julkort" && reward.card ? (
          <>
            <h2 id="lucka-title" className="font-sign text-3xl text-[color:var(--color-jul-gold)]">God jul!</h2>
            <div style={{ filter: "drop-shadow(0 0 22px rgba(255,95,95,0.95))" }}>
              <CardPlaceholder rarity="julkort" size="medium" name={reward.card.name} designKey={reward.card.designKey} showCaption={false} disableLightbox />
            </div>
            <p className="text-sm text-secondary">
              Du fick årets Julkort, <span className="font-semibold text-text">{reward.card.name}</span>. Det finns nu i din Samling.
            </p>
          </>
        ) : (
          <>
            <span className="text-6xl" aria-hidden>{rewardIcon(reward)}</span>
            <h2 id="lucka-title" className="font-display text-2xl font-bold">
              {reward.type === "diamonds" ? (
                <span className="text-diamonds">+{reward.amount} <DiamondIcon /></span>
              ) : (
                rewardShort(reward)
              )}
            </h2>
            {reward.type === "diamonds" && reward.missedJulkort && (
              <p className="text-sm text-secondary">Du missade en lucka, så det blev diamanter i stället för Julkortet.</p>
            )}
            {reward.type !== "diamonds" && !lucka.claimed && (
              <p className="text-sm text-secondary">Den är din. Öppna den nu eller när du vill.</p>
            )}
            {reward.type !== "diamonds" && lucka.claimed && (
              <p className="text-sm text-secondary">
                Gav {lucka.diamonds > 0 && <>{lucka.diamonds} <DiamondIcon /> och </>}{lucka.cards.length} kort.
              </p>
            )}
          </>
        )}

        <div className="flex w-full flex-col gap-2">
          {(reward.type === "chest" || reward.type === "pack") && !lucka.claimed && (
            <Button size="lg" disabled={busy} onClick={onClaim} className="w-full rounded-full font-bold">
              {reward.type === "chest" ? "Öppna kistan" : "Öppna packet"}
            </Button>
          )}
          <Button size="lg" variant="outline" onClick={onClose} className="w-full rounded-full">
            {(reward.type === "chest" || reward.type === "pack") && !lucka.claimed ? "Senare" : "Stäng"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
