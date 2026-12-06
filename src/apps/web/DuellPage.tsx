import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../components/shared/ui/button";
import { Input } from "../../components/shared/ui/input";
import type { AuthUser } from "../../types/auth";
import type { DuellListItem, DuellOverview, OpenUtmaning } from "../../types/duell";
import type { UserSearchResult } from "../../types/game";
import { fetchLineup, answerUtmaning, fetchDuellOverview, fetchOpenUtmaningar, publishOpenUtmaning, sendUtmaning, startBotduell, takeOpenUtmaning } from "../../utils/duellApi";
import { DuelliganSection } from "./DuelliganSection";
import { LineupEditor } from "./LineupEditor";
import { fetchFavoriter, searchUsers } from "../../utils/gameApi";

const MIN_INSATS = 5;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-4 flex flex-col gap-2">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-dashed border-hairline-strong bg-surface p-4 text-center text-sm text-secondary">{children}</p>
);

/** Search for a player and send them an Utmaning with an Insats. */
function NewUtmaning({ onSent }: { onSent: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [target, setTarget] = useState<UserSearchResult | null>(null);
  const [insats, setInsats] = useState(String(MIN_INSATS));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [favoriter, setFavoriter] = useState<UserSearchResult[]>([]);
  useEffect(() => { fetchFavoriter().then(setFavoriter).catch(() => {}); }, []);

  useEffect(() => {
    if (target || query.trim().length < 2) { setResults([]); return; }
    let live = true;
    searchUsers(query.trim()).then((r) => { if (live) setResults(r); }).catch(() => {});
    return () => { live = false; };
  }, [query, target]);

  async function send() {
    if (!target) return;
    setBusy(true); setError(null);
    try {
      await sendUtmaning(target.id, Number(insats));
      setTarget(null); setQuery(""); setInsats(String(MIN_INSATS));
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunde inte skicka utmaningen.");
    } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-surface p-4">
      {target ? (
        <p className="flex items-center justify-between">
          <span>Utmana <strong>{target.username}</strong></span>
          <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>Byt spelare</Button>
        </p>
      ) : (
        <>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Sök spelare" aria-label="Sök spelare" />
          {(query.trim().length < 2 ? favoriter : results).length > 0 && (
            <ul className="divide-y rounded-lg border">
              {(query.trim().length < 2 ? favoriter : results).map((u) => (
                <li key={u.id}>
                  <button type="button" className="min-h-11 w-full px-3 text-left hover:bg-raised" onClick={() => setTarget(u)}>
                    {u.isFavorit || query.trim().length < 2 ? "★ " : ""}{u.username}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {target && (
        <div className="flex items-end gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm text-secondary">
            Insats (minst {MIN_INSATS} diamanter)
            <Input type="number" min={MIN_INSATS} step={1} value={insats} onChange={(e) => setInsats(e.target.value)} />
          </label>
          <Button onClick={send} disabled={busy}>Skicka utmaning</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/** Public list of Öppna utmaningar plus a form to publish one. */
function OpenUtmaningar({ onChanged }: { onChanged: () => void }) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<"insats" | "date">("insats");
  const [open, setOpen] = useState<OpenUtmaning[] | null>(null);
  const [insats, setInsats] = useState(String(MIN_INSATS));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchOpenUtmaningar(sort).then(setOpen).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda listan."));
  }, [sort]);
  useEffect(() => { load(); }, [load]);

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true); setError(null);
    try { await action(); after?.(); } catch (e) { setError(e instanceof Error ? e.message : "Något gick fel."); }
    finally { setBusy(false); load(); onChanged(); }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end gap-2 rounded-xl border bg-surface p-4">
        <label className="flex flex-1 flex-col gap-1 text-sm text-secondary">
          Insats (minst {MIN_INSATS} diamanter)
          <Input type="number" min={MIN_INSATS} step={1} value={insats} onChange={(e) => setInsats(e.target.value)} />
        </label>
        <Button disabled={busy} onClick={() => run(() => publishOpenUtmaning(Number(insats)))}>Publicera</Button>
      </div>
      <div className="flex gap-2" role="group" aria-label="Sortera">
        <Button size="sm" variant={sort === "insats" ? "default" : "outline"} onClick={() => setSort("insats")}>Insats</Button>
        <Button size="sm" variant={sort === "date" ? "default" : "outline"} onClick={() => setSort("date")}>Datum</Button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {open && open.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
          {open.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-2 px-4 py-3">
              <span>
                {o.creator.username} <span className="text-secondary">· {o.creator.record.won}V {o.creator.record.drawn}O {o.creator.record.lost}F · Insats {o.insats} 💎</span>
                {o.own && <strong className="ml-2 rounded bg-raised px-1.5 py-0.5 text-xs">Din</strong>}
              </span>
              {o.own
                ? <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => answerUtmaning(o.id, "cancel"))}>Avbryt</Button>
                : <Button size="sm" disabled={busy} onClick={() => run(() => takeOpenUtmaning(o.id), () => navigate(`/duell/${o.id}`))}>Ta</Button>}
            </li>
          ))}
        </ul>
      ) : <Empty>Inga öppna utmaningar.</Empty>}
    </div>
  );
}

const BOT_INSATS = 10;

/** Play the bar's bot (Peppe) for a fixed Insats; one at a time. */
function Botduell({ inProgress, onStarted }: { inProgress: boolean; onStarted: () => void }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true); setError(null);
    try {
      const { duellId } = await startBotduell();
      navigate(`/duell/${duellId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Något gick fel.");
      onStarted();
    } finally { setBusy(false); }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border bg-surface p-4">
      <p className="text-sm text-secondary">
        Spela mot Peppe för {BOT_INSATS} diamanter. Vinner du får du 12 tillbaka.
        {inProgress && " Du har redan en pågående Botduell."}
        {error && <span role="alert" className="mt-1 block text-danger">{error}</span>}
      </p>
      <Button disabled={busy || inProgress} onClick={start}>Starta</Button>
    </div>
  );
}

function ListRow({ item, you, children }: { item: DuellListItem; you: string; children?: React.ReactNode }) {
  const other = item.challenger.id === you ? item.opponent : item.challenger;
  return (
    <li className="flex items-center justify-between gap-2 px-4 py-3">
      <span>{other.username} <span className="text-secondary">· Insats {item.insats} 💎</span></span>
      <span className="flex gap-2">{children}</span>
    </li>
  );
}

export function DuellPage({ currentUser }: { currentUser: AuthUser | null }) {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<DuellOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineupComplete, setLineupComplete] = useState(true);
  useEffect(() => { if (currentUser) fetchLineup().then((l) => setLineupComplete(l.complete)).catch(() => {}); }, [currentUser]);

  const load = useCallback(() => {
    fetchDuellOverview().then(setOverview).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda Duell."));
  }, []);
  useEffect(() => { if (currentUser) load(); }, [currentUser, load]);

  async function answer(id: string, verb: "accept" | "decline" | "cancel") {
    setError(null);
    try {
      await answerUtmaning(id, verb);
      if (verb === "accept") navigate(`/duell/${id}`); else load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Något gick fel.");
      load();
    }
  }

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-center">
        <h1 className="font-display text-2xl font-bold">Duell</h1>
        <p className="mb-5 mt-2 text-secondary">Logga in för att spela Duell.</p>
        <Button asChild><Link to="/auth?tab=login">Logga in</Link></Button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 py-3">
      <header className="px-4">
        <h1 className="font-display text-xl font-bold">Duell</h1>
        <p className="text-sm text-secondary">Fem rundor, högst poäng tar båda insatserna.</p>
      </header>
      {error && <p role="alert" className="px-4 text-sm text-danger">{error}</p>}
      {!lineupComplete && (
        <p role="alert" className="mx-4 rounded-md border border-danger/40 px-3 py-2 text-sm">
          <strong>Fyll din Lineup.</strong> Du behöver fem olika kort i din Lineup för att skapa, ta eller acceptera en utmaning och för att spela Botduell.
        </p>
      )}

      <DuelliganSection reloadKey={overview} />

      <Section title="Din Lineup"><LineupEditor onChange={(l) => setLineupComplete(l.complete)} /></Section>

      <Section title="Utmana en spelare"><NewUtmaning onSent={load} /></Section>

      <Section title="Botduell">
        <Botduell inProgress={Boolean(overview?.inProgress.some((d) => d.bot))} onStarted={load} />
      </Section>

      <Section title="Öppna utmaningar"><OpenUtmaningar onChanged={load} /></Section>

      <Section title="Pågående Duell">
        {overview && overview.inProgress.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
            {overview.inProgress.map((d) => (
              <ListRow key={d.id} item={d} you={currentUser.id}>
                <span className="text-sm text-secondary">Runda {d.round} · {d.score.you}–{d.score.opponent}</span>
                <Button asChild size="sm" variant={d.yourMove ? "default" : "outline"}>
                  <Link to={`/duell/${d.id}`}>{d.yourMove ? "Din tur" : "Öppna"}</Link>
                </Button>
              </ListRow>
            ))}
          </ul>
        ) : <Empty>Inga pågående Duell.</Empty>}
      </Section>

      <Section title="Inkommande utmaningar">
        {overview && overview.incoming.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
            {overview.incoming.map((d) => (
              <ListRow key={d.id} item={d} you={currentUser.id}>
                <Button size="sm" onClick={() => answer(d.id, "accept")}>Acceptera</Button>
                <Button size="sm" variant="outline" onClick={() => answer(d.id, "decline")}>Avböj</Button>
              </ListRow>
            ))}
          </ul>
        ) : <Empty>Inga inkommande utmaningar.</Empty>}
      </Section>

      <Section title="Skickade utmaningar">
        {overview && overview.sent.length > 0 ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
            {overview.sent.map((d) => (
              <ListRow key={d.id} item={d} you={currentUser.id}>
                <Button size="sm" variant="outline" onClick={() => answer(d.id, "cancel")}>Avbryt</Button>
              </ListRow>
            ))}
          </ul>
        ) : <Empty>Inga skickade utmaningar.</Empty>}
      </Section>

      <Section title="Historik (30 dagar)">
        {overview && overview.history.length > 0 ? (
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
        ) : <Empty>Inga avslutade Duell de senaste 30 dagarna.</Empty>}
      </Section>
    </main>
  );
}
