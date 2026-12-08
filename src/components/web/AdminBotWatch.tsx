import { useEffect, useState } from "react";
import { Button } from "../shared/ui/button";
import { fetchAdminBotWatch, type AdminBotFlag, type AdminBotPlayer } from "../../utils/adminApi";

const PERIODS = [[1, "24 timmar"], [7, "7 dagar"], [30, "30 dagar"]] as const;

const FLAG: Record<AdminBotFlag, { label: string; title: string; strong?: boolean }> = {
  too_fast: { label: "Omänskligt snabb", title: "Minst 5 drag snabbare än 2,5 s. Spelsidan låser knapparna i ca 3 s mellan rundorna.", strong: true },
  steady: { label: "Jämn takt", title: "Minst 50 drag som alla tog nästan exakt lika lång tid." },
  busy_hour: { label: "Många per timme", title: "Minst 90 Botduells inom en timme." },
  long_session: { label: "Lång session", title: "Minst 2 timmar utan en paus på 10 minuter." },
};

const percent = (n: number) => `${Math.round(n * 100)} %`;

/** Botduell pace and winnings per player, flagged where it looks like a script. */
export function AdminBotWatch() {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [players, setPlayers] = useState<AdminBotPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setError(null);
    setPlayers(null);
    fetchAdminBotWatch(days)
      .then((d) => { if (!stale) setPlayers(d.players); })
      .catch((e) => { if (!stale) setError(e instanceof Error ? e.message : "Kunde inte ladda."); });
    return () => { stale = true; };
  }, [days]);

  const flagged = players?.filter((p) => p.flags.length > 0).length ?? 0;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Botduell-vakt{players ? ` (${flagged} flaggade)` : ""}</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
        {PERIODS.map(([value, label]) => (
          <Button key={value} size="sm" variant={days === value ? "default" : "outline"} onClick={() => setDays(value)}>{label}</Button>
        ))}
      </div>
      <p className="text-xs text-secondary">
        En flagga betyder att något är värt att titta på, inte att det är fusk. Inget stoppas automatiskt.
        Matchar är hur ofta Spelkortet var samma siffra som Poängkortet, ett enkelt sätt att slå Peppe.
      </p>
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : !players ? (
        <p className="text-sm text-secondary">Laddar…</p>
      ) : players.length === 0 ? (
        <p className="text-sm text-secondary rounded-xl border bg-surface p-4">Inga Botduells under perioden.</p>
      ) : (
        <div className="rounded-xl border bg-surface overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-raised text-secondary sticky top-0">
              <tr>
                <th className="text-left px-4 py-2">Spelare</th>
                <th className="text-left px-4 py-2">Flaggor</th>
                <th className="text-right px-4 py-2">Botduells</th>
                <th className="text-right px-4 py-2">Netto 💎</th>
                <th className="text-right px-4 py-2">Vinster</th>
                <th className="text-right px-4 py-2">Matchar</th>
                <th className="text-right px-4 py-2">Mediandrag</th>
                <th className="text-right px-4 py-2">Snabba drag</th>
                <th className="text-right px-4 py-2">Flest/timme</th>
                <th className="text-right px-4 py-2">Längsta session</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {players.map((p) => (
                <tr key={p.userId}>
                  <td className="px-4 py-2">{p.username}</td>
                  <td className="px-4 py-2">
                    <span className="flex flex-wrap gap-1">
                      {p.flags.map((f) => (
                        <span key={f} title={FLAG[f].title} className={`whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs ${FLAG[f].strong ? "border-danger text-danger" : ""}`}>
                          {FLAG[f].label}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="text-right px-4 py-2">{p.duells}</td>
                  <td className="text-right px-4 py-2">{p.net > 0 ? `+${p.net}` : p.net}</td>
                  <td className="text-right px-4 py-2">{percent(p.winRate)}</td>
                  <td className="text-right px-4 py-2">{percent(p.matchRate)}</td>
                  <td className="text-right px-4 py-2 whitespace-nowrap">{p.medianMoveSeconds === null ? "–" : `${p.medianMoveSeconds.toLocaleString("sv-SE")} s`}</td>
                  <td className="text-right px-4 py-2">{p.tooFastMoves}</td>
                  <td className="text-right px-4 py-2">{p.busiestHour}</td>
                  <td className="text-right px-4 py-2 whitespace-nowrap">{p.longestSessionMinutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
