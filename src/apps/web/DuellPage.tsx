import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../components/shared/ui/button";
import { CardThumb } from "../../components/web/CardThumb";
import { DiamondIcon } from "../../components/web/DiamondIcon";
import type { AuthUser } from "../../types/auth";
import type { DuellInProgress, DuellListItem, DuellOverview, OpenUtmaning } from "../../types/duell";
import { fetchLineup, answerUtmaning, fetchDuellOverview, fetchOpenUtmaningar, startBotduell, takeOpenUtmaning, type Lineup } from "../../utils/duellApi";
import { cardById, errorMessage } from "../../utils/duellHelpers";
import { LineupEditor } from "./LineupEditor";
import { CreateDuell, Panel } from "./CreateDuell";
import { DuellHelpButton } from "./DuellExplainer";

const UTMANING_HOURS = 48;
const SHOWN = 4;
const MAX_OPEN = 5;
const BOT_INSATS = 10;

const hoursLeft = (createdAt: string) => Math.max(0, Math.ceil((new Date(createdAt).getTime() + UTMANING_HOURS * 3_600_000 - Date.now()) / 3_600_000));

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-dashed border-hairline-strong bg-surface p-4 text-center text-sm text-secondary">{children}</p>
);

type SortKey = "datum" | "insats";
type Sort = { by: SortKey; dir: 1 | -1 };

/** Sort chips: a second tap on the active chip flips the direction; newest / largest first by default. */
function SortChips({ sort, onPick, large }: { sort: Sort; onPick: (by: SortKey) => void; large?: boolean }) {
  return (
    <div className={`flex ${large ? "gap-2" : "gap-1"}`} role="group" aria-label="Sortera">
      {(["datum", "insats"] as const).map((by) => {
        const active = sort.by === by;
        return (
          <button
            key={by}
            type="button"
            onClick={() => onPick(by)}
            aria-pressed={active}
            className={`${large ? "px-4 py-2 text-sm" : "flex-1 px-2 py-1.5 text-[11px]"} min-h-9 rounded-full font-bold ${active ? "bg-diamonds text-black" : "bg-background/60 text-secondary"}`}
          >
            {by === "datum" ? "Datum" : "Insats"}{active ? (sort.dir === -1 ? " ↓" : " ↑") : ""}
          </button>
        );
      })}
    </div>
  );
}

const NEED_LINEUP = "Fyll din Lineup";

function UtmaningCard({ title, sub, insats, children, hint }: { title: string; sub: string; insats: number; children: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-background/60 p-2">
      <b className="block break-words text-sm leading-tight">{title}</b>
      <span className="text-[11px] text-secondary">{sub}</span>
      <b className="mt-1 flex items-center gap-1 text-sm">{insats}<DiamondIcon size={12} /></b>
      <div className="mt-2 flex gap-1">{children}</div>
      {hint && <span className="mt-1 block text-[11px] font-bold text-danger">{hint}</span>}
    </div>
  );
}

const takeBtn = "min-h-9 flex-1 rounded-lg bg-diamonds py-1.5 text-xs font-bold text-black disabled:opacity-50";
const quietBtn = "min-h-9 flex-1 rounded-lg bg-raised py-1.5 text-xs disabled:opacity-50";

/** Play the bar's bot (Peppe) for a fixed Insats; one at a time. */
function BotduellButton({ inProgress, lineupComplete, onError }: { inProgress: boolean; lineupComplete: boolean; onError: (m: string) => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      const { duellId } = await startBotduell();
      navigate(`/duell/${duellId}`);
    } catch (e) {
      onError(errorMessage(e));
    } finally { setBusy(false); }
  }
  return (
    <button type="button" disabled={busy || inProgress || !lineupComplete} onClick={start} className="min-h-11 flex-1 rounded-2xl bg-surface p-4 text-left disabled:opacity-60">
      <b>Botduell mot Peppe</b>
      <span className="block text-xs text-secondary">{!lineupComplete ? NEED_LINEUP : inProgress ? "Du har redan en pågående Botduell" : `${BOT_INSATS} 💎 · vinn 15`}</span>
    </button>
  );
}

function Matchup({ d, name }: { d: DuellInProgress; name: string }) {
  return (
    <Link to={`/duell/${d.id}`} className="relative flex w-full items-stretch overflow-hidden rounded-2xl border bg-surface text-left">
      <span className="flex-1 p-3"><span className="block text-[11px] text-secondary">Du</span><span className="font-display text-2xl font-bold">{d.score.you}</span></span>
      <span className="z-10 -mx-4 flex w-16 shrink-0 skew-x-[-10deg] flex-col items-center justify-center bg-accent text-on-accent">
        <b className="skew-x-[10deg] text-sm leading-none">{d.yourMove ? "DIN TUR" : "VS"}</b>
        <span className="skew-x-[10deg] text-[10px] font-bold">{d.insats} 💎 · R{d.round}</span>
      </span>
      <span className="min-w-0 flex-1 p-3 text-right"><span className="block truncate text-[11px] text-secondary">{name}</span><span className="font-display text-2xl font-bold">{d.score.opponent}</span></span>
    </Link>
  );
}

export function DuellPage({ currentUser }: { currentUser: AuthUser | null }) {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<DuellOverview | null>(null);
  const [open, setOpen] = useState<OpenUtmaning[] | null>(null);
  const [lineup, setLineup] = useState<Lineup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"create" | "lineup" | "all" | null>(null);
  const [showMine, setShowMine] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sort, setSort] = useState<Sort>({ by: "datum", dir: -1 });
  const [busy, setBusy] = useState(false);
  const lineupComplete = lineup?.complete ?? true;

  const load = useCallback(() => {
    fetchDuellOverview().then(setOverview).catch((e) => setError(errorMessage(e, "Kunde inte ladda Duell.")));
    fetchOpenUtmaningar("date").then(setOpen).catch((e) => setError(errorMessage(e, "Kunde inte ladda listan.")));
  }, []);
  useEffect(() => {
    if (!currentUser) return;
    load();
    fetchLineup().then(setLineup).catch(() => {});
  }, [currentUser, load]);

  /** Run an action, show its error, and always refresh the hub. */
  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true); setError(null);
    try { await action(); after?.(); } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); load(); }
  }
  const answer = (id: string, verb: "accept" | "decline" | "cancel") =>
    run(() => answerUtmaning(id, verb), verb === "accept" ? () => navigate(`/duell/${id}`) : undefined);
  const take = (id: string) => run(() => takeOpenUtmaning(id), () => navigate(`/duell/${id}`));
  const pick = (by: SortKey) => setSort((s) => (s.by === by ? { by, dir: (-s.dir) as 1 | -1 } : { by, dir: -1 }));

  const mine = useMemo(() => (open ?? []).filter((o) => o.own), [open]);
  const feed = useMemo(
    () => (open ?? []).filter((o) => !o.own).sort((a, b) => sort.dir * (sort.by === "datum" ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() : a.insats - b.insats)),
    [open, sort],
  );

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-center">
        <h1 className="font-display text-2xl font-bold">Duell</h1>
        <p className="mb-5 mt-2 text-secondary">Logga in för att spela Duell.</p>
        <Button asChild><Link to="/auth?tab=login">Logga in</Link></Button>
      </main>
    );
  }

  const other = (d: DuellListItem) => (d.challenger.id === currentUser.id ? d.opponent : d.challenger).username;
  const lineupIds = lineup?.cards ?? [];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 overflow-x-hidden px-4 py-3">
      <div className="flex items-center justify-between"><h1 className="font-display text-2xl font-bold">Duell</h1><DuellHelpButton /></div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!lineupComplete && (
        <p role="alert" className="rounded-md border border-danger/40 px-3 py-2 text-sm">
          <strong>Fyll din Lineup.</strong> Du behöver fem olika kort i din Lineup för att skapa, ta eller acceptera en utmaning och för att spela Botduell.
        </p>
      )}

      <button type="button" disabled={!lineupComplete} onClick={() => setPanel("create")} className="relative disabled:opacity-60 min-h-11 overflow-hidden rounded-3xl p-5 text-left" style={{ background: "linear-gradient(120deg,#ff7a59,#c2412a)" }}>
        <span className="text-xs font-bold text-on-accent/80">NY UTMANING · FRÅN 5 💎</span>
        <span className="block font-display text-3xl font-extrabold text-on-accent">Skapa duell</span>
        <span className="mt-1 block text-xs text-on-accent/80">{lineupComplete ? "Utmana en spelare eller öppna för alla" : NEED_LINEUP}</span>
        <span aria-hidden className="absolute -right-3 -top-3 text-[90px] opacity-20">⚔</span>
      </button>

      <div className="flex gap-3">
        <BotduellButton lineupComplete={lineupComplete} inProgress={Boolean(overview?.inProgress.some((d) => d.bot))} onError={(m) => { setError(m); load(); }} />
        <button type="button" onClick={() => setPanel("lineup")} className="min-h-11 flex-1 rounded-2xl bg-surface p-4">
          <span className="flex justify-center -space-x-2">
            {[0, 1, 2, 3, 4].map((i) => {
              const card = cardById.get(lineupIds[i] ?? "");
              return card
                ? <span key={i} className="w-7"><CardThumb card={card} copies={1} showName={false} /></span>
                : <span key={i} className="flex aspect-[4/5] w-7 items-center justify-center rounded-md border border-dashed border-hairline-strong bg-raised text-[10px] text-tertiary">{i + 1}</span>;
            })}
          </span>
          <span className="mt-1 block text-center text-xs text-secondary">Din Lineup · ändra</span>
        </button>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-bold tracking-widest text-secondary">PÅGÅENDE</h2>
        {overview && overview.inProgress.length > 0
          ? overview.inProgress.map((d) => <Matchup key={d.id} d={d} name={other(d)} />)
          : <Empty>Inga pågående Duell.</Empty>}
      </section>

      <div className="grid grid-cols-2 items-start gap-2">
        <section className="flex flex-col gap-2 rounded-2xl p-2" style={{ background: "rgba(255,122,89,.10)", border: "1px solid rgba(255,122,89,.35)" }}>
          <h2 className="px-1 text-[11px] font-extrabold tracking-widest text-accent">UTMANINGAR</h2>
          {overview && overview.incoming.length + overview.sent.length === 0 && <p className="px-1 text-xs text-secondary">Inga just nu.</p>}
          {overview?.incoming.map((d) => (
            <UtmaningCard key={d.id} title={other(d)} sub={`utmanar dig · ${hoursLeft(d.createdAt)} h`} insats={d.insats} hint={lineupComplete ? undefined : NEED_LINEUP}>
              <button disabled={busy || !lineupComplete} onClick={() => answer(d.id, "accept")} className="min-h-9 flex-1 rounded-lg bg-accent py-1.5 text-xs font-bold text-on-accent disabled:opacity-50">Ja</button>
              <button disabled={busy} onClick={() => answer(d.id, "decline")} className={quietBtn}>Nej</button>
            </UtmaningCard>
          ))}
          {overview?.sent.map((d) => (
            <UtmaningCard key={d.id} title={`Till ${other(d)}`} sub={`från dig · ${hoursLeft(d.createdAt)} h`} insats={d.insats}>
              <button disabled={busy} onClick={() => answer(d.id, "cancel")} className={quietBtn}>Avbryt</button>
            </UtmaningCard>
          ))}
        </section>

        <section className="flex flex-col gap-2 rounded-2xl p-2" style={{ background: "rgba(126,232,255,.10)", border: "1px solid rgba(126,232,255,.35)" }}>
          <h2 className="px-1 text-[11px] font-extrabold tracking-widest text-diamonds">ÖPPNA UTMANINGAR</h2>
          <SortChips sort={sort} onPick={pick} />
          {mine.length > 0 && (
            <div className="rounded-xl bg-background/60 p-2 ring-1 ring-diamonds/60">
              <button type="button" onClick={() => setShowMine((v) => !v)} aria-expanded={showMine} className="flex min-h-9 w-full items-center justify-between text-left">
                <span>
                  <span className="block text-[10px] font-extrabold text-diamonds">DINA ({mine.length}/{MAX_OPEN})</span>
                  <b className="flex items-center gap-1 text-sm">{mine.reduce((n, o) => n + o.insats, 0)}<DiamondIcon size={12} /> <span className="text-[11px] font-normal text-secondary">ute</span></b>
                </span>
                <span className="text-secondary">{showMine ? "▴" : "▾"}</span>
              </button>
              {showMine && (
                <div className="mt-2 flex flex-col gap-1">
                  {mine.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-1 rounded-lg bg-raised px-2 py-1 text-xs">
                      <span>{o.insats} 💎 · {hoursLeft(o.createdAt)} h</span>
                      <button disabled={busy} onClick={() => answer(o.id, "cancel")} className="min-h-9 px-1 font-bold text-danger disabled:opacity-50">Avbryt</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {open && feed.length === 0 && <p className="px-1 text-xs text-secondary">Inga just nu.</p>}
          {feed.slice(0, SHOWN).map((o) => (
            <UtmaningCard key={o.id} title={o.creator.username} sub={`${hoursLeft(o.createdAt)} h kvar`} insats={o.insats} hint={lineupComplete ? undefined : NEED_LINEUP}>
              <button disabled={busy || !lineupComplete} onClick={() => take(o.id)} className={takeBtn}>Ta den</button>
            </UtmaningCard>
          ))}
          {feed.length > SHOWN && <button type="button" onClick={() => setPanel("all")} className="min-h-9 rounded-xl bg-background/60 py-2 text-xs font-bold text-diamonds">Visa alla {feed.length} →</button>}
        </section>
      </div>

      <Link to="/topplista?tab=duelligan" className="flex min-h-12 items-center justify-between rounded-xl border bg-surface px-4 py-3">
        <span className="font-semibold">Duelligan</span>
        <span className="text-sm text-secondary">Veckans ranking i Topplista →</span>
      </Link>

      <section className="flex flex-col gap-2">
        <h2>
          <button type="button" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory} className="flex min-h-11 w-full items-center justify-between text-xs font-bold tracking-widest text-secondary">
            <span>HISTORIK (30 DAGAR){overview ? ` · ${overview.history.length}` : ""}</span>
            <span aria-hidden>{showHistory ? "▴" : "▾"}</span>
          </button>
        </h2>
        {showHistory && (overview && overview.history.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
            {overview.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <Link to={`/duell/${h.id}`}>
                  {h.opponent.username} <span className="text-secondary">· {h.score.you}–{h.score.opponent}</span>
                </Link>
                <strong>
                  {h.result?.outcome === "draw" ? "Oavgjort" : `${(h.result?.diamonds ?? 0) > 0 ? "+" : ""}${h.result?.diamonds ?? 0} 💎`}
                </strong>
              </li>
            ))}
          </ul>
        ) : <Empty>Inga avslutade Duell de senaste 30 dagarna.</Empty>)}
      </section>

      <Panel open={panel === "create"} close={() => setPanel(null)} title="Skapa duell">
        <CreateDuell onDone={() => { setPanel(null); load(); }} />
      </Panel>
      <Panel open={panel === "lineup"} close={() => setPanel(null)} title="Din Lineup">
        <LineupEditor onChange={setLineup} />
      </Panel>
      <Panel open={panel === "all"} close={() => setPanel(null)} title={`Öppna utmaningar (${feed.length})`}>
        <div className="mb-3"><SortChips sort={sort} onPick={pick} large /></div>
        <div className="flex flex-col gap-2">
          {feed.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-2 rounded-2xl bg-surface p-3">
              <span><b>{o.creator.username}</b><br /><span className="text-xs text-secondary">{o.creator.record.won}V {o.creator.record.drawn}O {o.creator.record.lost}F · {hoursLeft(o.createdAt)} h kvar</span></span>
              <button disabled={busy || !lineupComplete} onClick={() => take(o.id)} className="min-h-11 rounded-xl bg-diamonds px-4 font-bold text-black disabled:opacity-50">{lineupComplete ? `Ta · ${o.insats} 💎` : NEED_LINEUP}</button>
            </div>
          ))}
        </div>
      </Panel>
    </main>
  );
}
