import { useEffect, useState } from "react";
import { Button } from "../../components/shared/ui/button";
import { Input } from "../../components/shared/ui/input";
import type { UserSearchResult } from "../../types/game";
import { publishOpenUtmaning, sendUtmaning } from "../../utils/duellApi";
import { errorMessage } from "../../utils/duellHelpers";
import { fetchFavoriter, searchUsers } from "../../utils/gameApi";

export const MIN_INSATS = 5;

/** Slide-in panel used by the Duell page ("Duellen" look). Stays mounted so it can animate. */
export function Panel({ open, close, title, children }: { open: boolean; close: () => void; title: string; children: React.ReactNode }) {
  return (
    <div
      aria-hidden={!open}
      className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto bg-background shadow-2xl transition-transform duration-300"
      style={{ transform: open ? "translateX(0)" : "translateX(105%)", visibility: open ? "visible" : "hidden" }}
    >
      <div className="sticky top-0 z-10 flex items-center gap-3 bg-background/95 px-4 py-3 backdrop-blur">
        <button type="button" onClick={close} className="min-h-11 min-w-11 text-secondary" aria-label="Stäng">←</button>
        <h2 className="font-display text-lg font-bold">{title}</h2>
      </div>
      <div className="px-4 pb-24">{open && children}</div>
    </div>
  );
}

type Audience = "open" | "player";

/**
 * Skapa duell: step 1 the Insats, step 2 the audience. Nothing is held until the
 * second step finishes, so abandoning the flow costs nothing.
 */
export function CreateDuell({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [insats, setInsats] = useState(String(MIN_INSATS));
  const [audience, setAudience] = useState<Audience>("open");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [favoriter, setFavoriter] = useState<UserSearchResult[]>([]);
  const [target, setTarget] = useState<UserSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const amount = Number(insats);
  const insatsOk = Number.isInteger(amount) && amount >= MIN_INSATS;

  useEffect(() => { fetchFavoriter().then(setFavoriter).catch(() => {}); }, []);
  useEffect(() => {
    if (target || query.trim().length < 2) { setResults([]); return; }
    let live = true;
    searchUsers(query.trim()).then((r) => { if (live) setResults(r); }).catch(() => {});
    return () => { live = false; };
  }, [query, target]);

  function next() {
    if (!insatsOk) { setError(`Insatsen måste vara ett heltal på minst ${MIN_INSATS} diamanter.`); return; }
    setError(null); setStep(2);
  }

  async function finish() {
    setBusy(true); setError(null);
    try {
      if (audience === "open") await publishOpenUtmaning(amount);
      else if (target) await sendUtmaning(target.id, amount);
      onDone();
    } catch (e) {
      setError(errorMessage(e, "Kunde inte skapa utmaningen."));
    } finally { setBusy(false); }
  }

  const list = query.trim().length < 2 ? favoriter : results;
  const canFinish = audience === "open" || target !== null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-secondary">Steg {step} av 2</p>
      {step === 1 ? (
        <>
          <label className="flex flex-col gap-1 text-sm text-secondary">
            Insats (minst {MIN_INSATS} diamanter)
            <Input type="number" min={MIN_INSATS} step={1} value={insats} onChange={(e) => setInsats(e.target.value)} />
          </label>
          <p className="text-sm text-secondary">Insatsen reserveras först när du är klar i nästa steg.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button onClick={next}>Nästa</Button>
        </>
      ) : (
        <>
          <p>Insats: <strong>{amount} 💎</strong></p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Vem?">
            <Button variant={audience === "open" ? "default" : "outline"} onClick={() => setAudience("open")}>Öppen utmaning</Button>
            <Button variant={audience === "player" ? "default" : "outline"} onClick={() => setAudience("player")}>Utmaning till en spelare</Button>
          </div>
          {audience === "open" ? (
            <p className="text-sm text-secondary">Alla andra spelare kan ta din utmaning.</p>
          ) : target ? (
            <p className="flex items-center justify-between">
              <span>Utmana <strong>{target.username}</strong></span>
              <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>Byt spelare</Button>
            </p>
          ) : (
            <>
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Sök spelare" aria-label="Sök spelare" />
              {list.length > 0 && (
                <ul className="divide-y rounded-lg border">
                  {list.map((u) => (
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
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setStep(1); setError(null); }} disabled={busy}>Tillbaka</Button>
            <Button className="flex-1" onClick={finish} disabled={busy || !canFinish}>
              {audience === "open" ? "Skapa Öppen utmaning" : "Skapa Utmaning till en spelare"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
