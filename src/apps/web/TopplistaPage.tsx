import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../components/shared/ui/button";
import type { AuthUser } from "../../types/auth";
import type { LeaderboardEntry } from "../../types/game";
import { fetchLeaderboard } from "../../utils/gameApi";
import { DuelliganSection } from "./DuelliganSection";

type TopplistaPageProps = { currentUser: AuthUser | null };

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

export function TopplistaPage({ currentUser }: TopplistaPageProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(!!currentUser);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "duelligan" ? "duelligan" : "samlare";
  const selectTab = (t: "samlare" | "duelligan") =>
    setSearchParams(t === "duelligan" ? { tab: "duelligan" } : {}, { replace: true });

  useEffect(() => {
    if (!currentUser) return;
    setIsLoading(true);
    setError(null);
    fetchLeaderboard()
      .then(setEntries)
      .catch((e) => setError(e instanceof Error ? e.message : "Kunde inte ladda topplistan."))
      .finally(() => setIsLoading(false));
  }, [currentUser]);

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-center">
        <h1 className="font-display text-2xl font-bold">Topplista</h1>
        <p className="mb-5 mt-2 text-secondary">Logga in för att se topplistan.</p>
        <Button asChild><Link to="/auth?tab=login">Logga in</Link></Button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 py-3">
      <header className="px-4">
        <h1 className="font-display text-xl font-bold">Topplista</h1>
        {tab === "samlare" && (
          <p className="text-sm text-secondary">
            Poäng för unika kort: legendary 20, epic 10, rare 5, common 1. Vid lika avgör flest unika legendary, sedan epic och rare.
          </p>
        )}
      </header>

      <div role="tablist" className="mx-4 grid grid-cols-2 gap-1 rounded-xl border bg-surface p-1">
        {([["samlare", "Samlare"], ["duelligan", "Duelligan"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => selectTab(key)}
            className={`min-h-10 rounded-lg text-sm font-semibold transition-colors ${tab === key ? "bg-raised text-primary" : "text-secondary"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "duelligan" && <DuelliganSection />}

      {tab === "samlare" && error && <p className="px-4 text-sm text-danger">{error}</p>}

      {tab !== "samlare" ? null : isLoading ? (
        <div className="mx-4 rounded-xl border border-dashed border-hairline-strong bg-surface p-6 text-center text-secondary">
          Laddar topplista...
        </div>
      ) : entries.length === 0 ? (
        <div className="mx-4 rounded-xl border border-dashed border-hairline-strong bg-surface p-6 text-center text-secondary">
          Inga spelare på topplistan ännu.
        </div>
      ) : (
        <ol className="mx-4 divide-y overflow-hidden rounded-xl border bg-surface">
          {entries.map((entry) => {
            const isMe = entry.userId === currentUser.id;
            return (
              <li key={entry.userId} className={isMe ? "bg-raised" : ""}>
                <Link
                  to={`/spelare/${entry.userId}`}
                  className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-raised"
                >
                  <span className="w-8 shrink-0 text-center font-display text-lg font-bold tabular-nums text-secondary">
                    {MEDALS[entry.rank] ?? entry.rank}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className={`truncate ${isMe ? "font-semibold" : ""}`}>{entry.username}</span>
                      {isMe && <span className="shrink-0 text-xs text-secondary">(du)</span>}
                    </span>
                    <span className="block text-[11px] leading-snug text-tertiary">
                      {entry.total} unika kort · {entry.legendary} legendary · {entry.epic} epic · {entry.rare} rare
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-lg font-bold tabular-nums">
                    {entry.points.toLocaleString("sv-SE")} <span className="text-xs font-normal text-secondary">p</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
