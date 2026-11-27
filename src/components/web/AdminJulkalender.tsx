import { useEffect, useState } from "react";
import { fetchAdminJulkalender, type AdminJulkalender as Data, type AdminLuckaReward } from "../../utils/adminApi";

const RARITIES = ["common", "rare", "epic", "legendary", "special", "julkort"];
const fmt = (n: number) => n.toLocaleString("sv-SE");

function rewardText(r: AdminLuckaReward | null) {
  if (!r) return "–";
  if (r.type === "diamonds") return `${fmt(r.amount)} diamanter`;
  if (r.type === "chest") return r.label;
  if (r.type === "pack") return r.label;
  return `Julkort: ${r.card?.name ?? "saknas"}`;
}

/**
 * Admin view of the Julkalender: per Lucka, how many players opened it and what
 * it actually paid out (Diamonds directly and from Chests, Copies by Rarity), so
 * next year's rewards can be tuned. Rewards themselves are set in game-content.json.
 */
export function AdminJulkalender() {
  const [data, setData] = useState<Data | null>(null);
  const [year, setYear] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    fetchAdminJulkalender(year).then(setData).catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda."));
  }, [year]);

  if (error) return <p className="pt-2 text-sm text-danger">{error}</p>;
  if (!data) return <p className="pt-2 text-sm text-secondary">Laddar…</p>;
  if (!data.year) return <p className="pt-2 text-sm text-secondary">Ingen julkalender i game-content.json.</p>;

  const totals = data.luckor.reduce(
    (t, l) => {
      t.opened += l.opened;
      t.diamonds += l.diamonds;
      for (const [r, n] of Object.entries(l.copiesByRarity)) t.copies[r] = (t.copies[r] ?? 0) + n;
      return t;
    },
    { opened: 0, diamonds: 0, copies: {} as Record<string, number> },
  );
  const rarities = RARITIES.filter((r) => totals.copies[r]);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-lg font-semibold">Julkalender {data.year}</h2>
        {data.years.length > 1 && (
          <select
            value={data.year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-9 rounded-md border border-hairline bg-surface px-2 text-sm"
            aria-label="År"
          >
            {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        )}
        <span className="text-sm text-secondary">
          {fmt(data.players)} spelare · {fmt(totals.opened)} luckor öppnade · {fmt(totals.diamonds)} diamanter utbetalda
          {data.today ? ` · i dag: lucka ${data.today}` : ""}
        </span>
      </div>

      {data.problems.length > 0 && (
        <div className="rounded-lg border border-danger/50 bg-danger/10 p-3 text-sm">
          <p className="font-semibold text-danger">Julkalendern är inte klar:</p>
          <ul className="mt-1 list-disc pl-5 text-text">
            {data.problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs uppercase tracking-wider text-tertiary">
            <tr>
              <th className="px-3 py-2">Lucka</th>
              <th className="px-3 py-2">Belöning</th>
              <th className="px-3 py-2 text-right">Öppnade</th>
              <th className="px-3 py-2 text-right">Andel</th>
              <th className="px-3 py-2 text-right">Kista/pack öppnad</th>
              <th className="px-3 py-2 text-right">Diamanter</th>
              {rarities.map((r) => <th key={r} className="px-3 py-2 text-right capitalize">{r}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {data.luckor.map((l) => {
              const instant = l.reward?.type === "diamonds" || l.reward?.type === "julkort";
              return (
                <tr key={l.day} className={l.day === data.today ? "bg-accent/10" : ""}>
                  <td className="px-3 py-1.5 tabular-nums">{l.day}</td>
                  <td className="px-3 py-1.5">{rewardText(l.reward)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.opened)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-secondary">
                    {data.players ? `${Math.round((100 * l.opened) / data.players)} %` : "–"}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-secondary">{instant ? "–" : `${fmt(l.claimed)}/${fmt(l.opened)}`}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt(l.diamonds)}</td>
                  {rarities.map((r) => <td key={r} className="px-3 py-1.5 text-right tabular-nums">{fmt(l.copiesByRarity[r] ?? 0)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-tertiary">
        Belöningarna ställs in i game-content.json under "julkalender". Andel räknas mot alla spelare som finns i dag.
      </p>
    </div>
  );
}
