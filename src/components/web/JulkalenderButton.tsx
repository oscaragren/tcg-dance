import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { JulkalenderResponse } from "../../types/game";
import { fetchJulkalender } from "../../utils/gameApi";

/**
 * The Julkalender's way in from Hem. Shown 1–24 December (30 November as a sneak peek), and afterwards only
 * while the player still has a Chest or Pack from a Lucka to open. The dot
 * means today's Lucka (or a gift from one) is still waiting.
 */
export function JulkalenderButton({ className = "" }: { className?: string }) {
  const [cal, setCal] = useState<JulkalenderResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchJulkalender().then((c) => { if (!cancelled) setCal(c); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  if (!cal?.visible) return null;
  const waiting = cal.todayUnopened || cal.pending.length > 0;
  const subtitle = cal.preview
    ? "Första luckan öppnas i natt!"
    : cal.todayUnopened
    ? `Lucka ${cal.today} väntar på dig!`
    : cal.pending.length > 0
      ? "Du har en present kvar att öppna"
      : cal.today === 24
        ? "God jul! Vi ses nästa år"
        : "Dagens lucka är öppnad. Ny lucka i morgon";

  return (
    <Link
      to="/julkalender"
      className={`lucka-door relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-left shadow-lg shadow-black/30 ${className}`}
    >
      <span className="text-2xl" aria-hidden>🎄</span>
      <span className="min-w-0 flex-1">
        <span className="block font-sign text-lg leading-tight text-[color:var(--color-jul-gold)]">Julkalender</span>
        <span className="block truncate text-xs text-text/85">{subtitle}</span>
      </span>
      <span aria-hidden className="pointer-events-none absolute -right-1 -top-2 select-none text-4xl text-white/10">❄</span>
      {waiting && (
        <span className="relative flex h-3 w-3 shrink-0" aria-label="Något väntar i julkalendern">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-accent" />
        </span>
      )}
    </Link>
  );
}
