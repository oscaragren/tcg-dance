import { useEffect, useState } from "react";
import { Button } from "../shared/ui/button";
import { AdminBotWatch } from "./AdminBotWatch";
import {
  cancelAdminChallenge,
  cancelAdminDuell,
  fetchAdminDuells,
  fetchAdminDuelligan,
  setAdminDuelliganExclusion,
  type AdminDuelligan,
  type AdminDuell,
  type AdminDuellChallenge,
} from "../../utils/adminApi";

const STATUS: Record<AdminDuell["status"], string> = {
  active: "Pågår",
  finished: "Avslutad",
  cancelled_by_admin: "Avbruten av admin",
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("sv-SE") : "–");

/** Admin view of Duells (in progress and finished) and open challenges, with cancel-and-refund. */
export function AdminDuells() {
  const [data, setData] = useState<{ duells: AdminDuell[]; challenges: AdminDuellChallenge[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [kind, setKind] = useState<"" | "bot" | "player">("");
  const [league, setLeague] = useState<AdminDuelligan | null>(null);
  /** An ended, unpaid week being edited; undefined is the current week. */
  const [week, setWeek] = useState<string | undefined>(undefined);

  const load = () => Promise.all([fetchAdminDuells(kind || undefined), fetchAdminDuelligan(week)])
    .then(([d, l]) => { setData(d); setLeague(l); }).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda."));
  useEffect(() => { void load(); }, [kind, week]);

  const run = (action: () => Promise<unknown>, question: string) => {
    if (!window.confirm(question)) return;
    setError(null);
    action().then(load).catch((e) => setError(e instanceof Error ? e.message : "Det gick inte."));
  };

  if (!data) return <p className="pt-2 text-sm text-secondary">{error ?? "Laddar…"}</p>;
  return (
    <div className="space-y-6 pt-2">
      {error && <p className="text-sm text-danger">{error}</p>}
      <AdminBotWatch />
      {league && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Duelligan, veckan slutar {when(league.weekEndsAt)}</h3>
          {(league.unpaidWeeks.length > 0 || week) && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Vecka">
              <Button size="sm" variant={week ? "outline" : "default"} onClick={() => setWeek(undefined)}>Den här veckan</Button>
              {league.unpaidWeeks.map((w) => (
                <Button key={w} size="sm" variant={week === w ? "default" : "outline"} onClick={() => setWeek(w)}>Ej utbetald vecka från {when(w)}</Button>
              ))}
            </div>
          )}
          <div className="rounded-xl border bg-surface overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary sticky top-0">
                <tr><th className="text-left px-4 py-2">Plats</th><th className="text-left px-4 py-2">Spelare</th><th className="text-right px-4 py-2">Duells</th><th className="text-right px-4 py-2">Netto 💎</th><th /></tr>
              </thead>
              <tbody className="divide-y">
                {league.standings.map((r) => (
                  <tr key={r.userId}>
                    <td className="px-4 py-2">{r.rank ?? "–"}</td>
                    <td className="px-4 py-2">{r.username}{r.banned ? " (avstängd)" : ""}{r.excluded ? " (utesluten)" : ""}</td>
                    <td className="text-right px-4 py-2">{r.duells}</td>
                    <td className="text-right px-4 py-2">{r.net}</td>
                    <td className="px-4 py-2 text-right">
                      <Button variant="outline" onClick={() => run(() => setAdminDuelliganExclusion(r.userId, !r.excluded, week), r.excluded ? `Släpp in ${r.username} i veckans priser igen?` : `Utesluta ${r.username} från veckans priser?`)}>
                        {r.excluded ? "Ta bort uteslutning" : "Uteslut"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4 className="text-sm font-semibold pt-2">Par (3+ Duells mot varandra denna vecka)</h4>
          {league.par.length === 0 ? (
            <p className="text-sm text-secondary rounded-xl border bg-surface p-4">Inga par.</p>
          ) : (
            <ul className="text-sm divide-y rounded-xl border bg-surface">
              {league.par.map((p) => (
                <li key={`${p.a.userId}-${p.b.userId}`} className="px-4 py-2">
                  {p.a.username} och {p.b.username} · {p.duells} Duells · {p.a.username} netto {p.netToA > 0 ? "+" : ""}{p.netToA} 💎
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {([
        ["open", "Öppna utmaningar", "Inga öppna utmaningar."],
        ["direct", "Utmaningar till en spelare", "Inga utmaningar till en spelare."],
      ] as const).map(([k, title, empty]) => {
        const list = data.challenges.filter((c) => (k === "open" ? c.kind === "open" : c.kind !== "open"));
        return (
          <section key={k} className="space-y-2">
            <h3 className="text-sm font-semibold">{title} ({list.length})</h3>
            {list.length === 0 ? (
              <p className="text-sm text-secondary rounded-xl border bg-surface p-4">{empty}</p>
            ) : (
              <ul className="text-sm divide-y rounded-xl border bg-surface">
                {list.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <span>
                      {c.kind === "open" ? "Öppen utmaning" : `Utmaning till ${c.target?.username}`} från {c.creator.username} · {c.insats} 💎 · {when(c.createdAt)}
                    </span>
                    <Button variant="outline" onClick={() => run(() => cancelAdminChallenge(c.id), "Avbryta utmaningen och ge tillbaka Insatsen?")}>
                      Avbryt och återbetala
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Duells ({data.duells.length})</h3>
        <select className="rounded-lg border bg-surface px-2 py-1 text-sm" value={kind} onChange={(e) => setKind(e.target.value as "" | "bot" | "player")}>
          <option value="">Alla</option>
          <option value="player">Spelare</option>
          <option value="bot">Botduell</option>
        </select>
        {data.duells.length === 0 ? (
          <p className="text-sm text-secondary rounded-xl border bg-surface p-4">Inga Duells ännu.</p>
        ) : (
          <div className="rounded-xl border bg-surface overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-raised text-secondary sticky top-0">
                <tr>
                  <th className="text-left px-4 py-2">Startad</th>
                  <th className="text-left px-4 py-2">Spelare</th>
                  <th className="text-right px-4 py-2">Insats</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Vinnare</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.duells.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2 whitespace-nowrap">{when(d.startedAt ?? d.createdAt)}</td>
                    <td className="px-4 py-2">{d.challenger.username} mot {d.opponent.username}</td>
                    <td className="text-right px-4 py-2">{d.insats}</td>
                    <td className="px-4 py-2">{STATUS[d.status] ?? d.status}</td>
                    <td className="px-4 py-2">{d.status === "finished" ? (d.winner?.username ?? "Oavgjort") : "–"}</td>
                    <td className="px-4 py-2 text-right">
                      {d.status === "active" && (
                        <Button variant="outline" onClick={() => run(() => cancelAdminDuell(d.id), "Avbryta Duellen och ge tillbaka båda Insatserna?")}>
                          Avbryt och återbetala båda
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
