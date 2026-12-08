import { useEffect, useState } from "react";
import type { Duelligan, DuelliganPlacePrize } from "../../types/duell";
import { fetchDuelligan } from "../../utils/duellApi";
import { useNow } from "../../utils/useNow";

const MIN_DUELLS = 3;

function countdown(ms: number) {
  if (ms <= 0) return "0 min";
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return days > 0 ? `${days} d ${hours} h` : `${hours} h ${minutes % 60} min`;
}

const net = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Gold, silver and bronze for the first three places. */
const PODIUM: Record<number, { medal: string; style: string }> = {
  1: { medal: "🥇", style: "bg-[#f2b134]/15 shadow-[inset_3px_0_0_#f2b134]" },
  2: { medal: "🥈", style: "bg-[#c3ccd8]/15 shadow-[inset_3px_0_0_#c3ccd8]" },
  3: { medal: "🥉", style: "bg-[#cd7f32]/15 shadow-[inset_3px_0_0_#cd7f32]" },
};

const CHEST_NAME = { bronze: "bronskista", silver: "silverkista", gold: "guldkista" };

const reward = (p: DuelliganPlacePrize) =>
  [`${p.diamonds} diamanter`, p.chestType && CHEST_NAME[p.chestType], p.packs > 0 && `${p.packs} pack`]
    .filter(Boolean)
    .join(" + ");

/** Weekly Duelligan standings with the viewer's own row and a countdown to the week's end. */
export function DuelliganSection({ reloadKey }: { reloadKey?: unknown }) {
  const [data, setData] = useState<Duelligan | null>(null);
  const now = useNow(60_000);
  useEffect(() => { fetchDuelligan().then(setData).catch(() => {}); }, [reloadKey]);

  if (!data) return null;
  const { top, you } = data;
  const inTop = top.some((r) => r.username === you.username);
  return (
    <section className="mx-4 flex flex-col gap-2">
      <p className="text-sm text-secondary">
        Veckan slutar om {countdown(Date.parse(data.weekEndsAt) - now)}. Minst {MIN_DUELLS} Duell mot andra spelare för att rankas.
      </p>
      <div className="overflow-hidden rounded-xl border bg-surface">
        <h2 className="px-4 pt-2 text-sm font-semibold">Veckans priser</h2>
        <ul className="mt-1 divide-y">
          {data.prizes.map((p) => (
            <li key={p.from} className={`flex items-center gap-3 px-4 py-2 text-sm ${PODIUM[p.from]?.style ?? ""}`}>
              <span className="w-10 shrink-0 text-secondary">
                {PODIUM[p.from]?.medal ?? `${p.from}–${p.to}`}
              </span>
              <span className="flex-1">{reward(p)}</span>
            </li>
          ))}
        </ul>
      </div>
      {top.length > 0 ? (
        <ol className="divide-y overflow-hidden rounded-xl border bg-surface">
          {top.map((r) => (
            <li key={r.username} className={`flex items-center gap-3 px-4 py-2 ${PODIUM[r.rank]?.style ?? ""} ${r.username === you.username ? "font-semibold" : ""}`}>
              <span className="w-6 text-secondary">{PODIUM[r.rank]?.medal ?? r.rank}</span>
              <span className="flex-1 truncate">{r.username}</span>
              <span className="text-sm text-secondary">{r.duells} Duell</span>
              <span>{net(r.net)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed border-hairline-strong bg-surface p-4 text-center text-sm text-secondary">
          Ingen är rankad än den här veckan.
        </p>
      )}
      {data.lastWeek && data.lastWeek.top.length > 0 && (
        <details className="rounded-xl border bg-surface px-4 py-2">
          <summary className="cursor-pointer text-sm font-semibold">Förra veckans topp 10</summary>
          <ol className="mt-2 divide-y">
            {data.lastWeek.top.map((r) => (
              <li key={r.username} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-6 text-secondary">{r.rank}</span>
                <span className="flex-1 truncate">{r.username}</span>
                <span>{net(r.net)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {!inTop && (
        <p className="flex items-center gap-3 rounded-xl border bg-surface px-4 py-2 font-semibold">
          <span className="w-6 text-secondary">{you.qualified ? you.rank : "–"}</span>
          <span className="flex-1 truncate">{you.username} (du)</span>
          <span className="text-sm font-normal text-secondary">
            {you.qualified ? `${you.duells} Duell` : `${you.duells}/${MIN_DUELLS} duells till du rankas`}
          </span>
          <span>{net(you.net)}</span>
        </p>
      )}
    </section>
  );
}
