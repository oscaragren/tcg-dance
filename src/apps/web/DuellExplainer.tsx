import { useState, type ReactNode } from "react";
import { Panel } from "./CreateDuell";
import { DiamondIcon } from "../../components/web/DiamondIcon";

/*
 * "Så funkar Duell": a picture and one line per topic, the fine print behind "Mer".
 * Terms and numbers follow GLOSSARY.md and server/duell/rules.mjs: Insats min 5,
 * 24 h per round, 48 h Utmaning expiry, Botduell 10 in / 15 back,
 * at most 5 Öppna utmaningar and 5 Duells in progress.
 */

/** A Spelkort as on the game stage: its number and a strength gauge. */
function Spelkort({ rank, gold, faded }: { rank: number; gold?: boolean; faded?: boolean }) {
  return (
    <span className={`flex w-11 shrink-0 gap-0.5 ${faded ? "opacity-40" : ""}`}>
      <span className="flex w-1 flex-col-reverse gap-px overflow-hidden rounded-full bg-black/50" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => <i key={i} className="flex-1" style={{ background: i <= rank ? `hsl(${40 - rank * 7} 90% 55%)` : "transparent" }} />)}
      </span>
      <span className={`flex aspect-[4/5] flex-1 items-center justify-center rounded-lg border-2 bg-raised font-display text-xl font-bold ${gold ? "border-rarity-legendary" : "border-hairline-strong"}`}>{rank}</span>
    </span>
  );
}

const Row = ({ children }: { children: ReactNode }) => <div className="flex items-center justify-center gap-3 text-center">{children}</div>;

const Op = ({ children }: { children: ReactNode }) => <span className="text-lg font-bold text-secondary">{children}</span>;

const Who = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="flex flex-col items-center gap-1">{children}<span className="text-[11px] text-secondary">{label}</span></span>
);

const Tile = ({ big, small }: { big: ReactNode; small: string }) => (
  <span className="flex flex-1 flex-col items-center gap-1 rounded-xl bg-raised px-1 py-2">
    <b className="flex items-center gap-1 font-display text-xl">{big}</b>
    <span className="text-[11px] leading-tight text-secondary">{small}</span>
  </span>
);

const Diamonds = ({ n }: { n: number }) => <>{n}<DiamondIcon size={14} /></>;

const SECTIONS: { title: string; picture: ReactNode; line: string; steps?: string[]; more?: string }[] = [
  {
    title: "Så spelas en Duell",
    picture: (
      <Row>
        <Who label="Du"><Spelkort rank={5} /></Who>
        <Who label="Poängkort"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent font-display text-2xl font-extrabold text-on-accent">4</span></Who>
        <Who label="Motståndaren"><Spelkort rank={3} faded /></Who>
      </Row>
    ),
    line: "Du spelar 5 mot 3 och får rundans 4 poäng.",
    steps: [
      "Ett Poängkort vänds. Det visar vad rundan är värd, 1 till 5 poäng.",
      "Ni väljer hemligt varsitt Spelkort. Båda visas när ni har valt.",
      "Högsta Spelkortet tar poängen. Är de lika får ingen dem.",
      "Efter fem rundor vinner den med flest poäng.",
    ],
  },
  {
    title: "Din Lineup",
    picture: <Row>{[1, 2, 3, 4, 5].map((n) => <Spelkort key={n} rank={n} />)}</Row>,
    line: "Dina fem Spelkort, från svagast till starkast.",
    steps: [
      "Välj fem olika Kort ur din samling, ett för varje siffra.",
      "Varje Spelkort kan bara spelas en gång per Duell.",
      "Du kan aldrig förlora Korten i din Lineup.",
    ],
    more: "Du kan byta Lineup när du vill, även mitt i en Duell. Spelade rundor behåller Kortet som visades. Motståndaren ser bara siffrorna: ett Kort syns först när du har spelat det.",
  },
  {
    title: "Rariteten spelar ingen roll",
    picture: (
      <Row>
        <Who label="Vanligt Kort"><Spelkort rank={5} /></Who>
        <Op>slår</Op>
        <Who label="Legendariskt"><Spelkort rank={4} gold /></Who>
      </Row>
    ),
    line: "Bara siffran räknas. Kortet är utseendet.",
  },
  {
    title: "Du förlorar aldrig några Kort",
    picture: (
      <Row>
        <Tile big="🔒 Kort" small="stannar hos dig" />
        <Tile big={<>Diamanter <DiamondIcon size={14} /></>} small="står på spel" />
      </Row>
    ),
    line: "Din samling rörs aldrig.",
    more: "Byter du bort ett Kort i din Lineup blir platsen tom. Fyll den innan du startar något nytt. Pågående Duells fortsätter.",
  },
  {
    title: "Insats och utmaningar",
    picture: (
      <Row>
        <Tile big={<Diamonds n={20} />} small="din Insats" />
        <Op>+</Op>
        <Tile big={<Diamonds n={20} />} small="motståndarens" />
        <Op>→</Op>
        <Tile big={<Diamonds n={40} />} small="till vinnaren" />
      </Row>
    ),
    line: "Skapa duell → välj Insats (minst 5) → alla eller en spelare. Oavgjort: båda får tillbaka.",
    more: "Insatsen reserveras när du valt vem, och kommer tillbaka om utmaningen avböjs, avbryts eller går ut. Du kan inte ändra vem den gäller: avbryt och skapa en ny. Högst 5 Öppna utmaningar ute och 5 Duells pågående.",
  },
  {
    title: "Tid",
    picture: (
      <Row>
        <Tile big="⏱ 24 h" small="per runda" />
        <Tile big="⏳ 48 h" small="att svara på en utmaning" />
      </Row>
    ),
    line: "Missar du en runda förlorar du Duellen.",
    more: "Missar ni båda blir det oavgjort och ni får tillbaka er Insats.",
  },
  {
    title: "Botduell mot Peppe",
    picture: (
      <Row>
        <Tile big={<Diamonds n={10} />} small="Insats" />
        <Op>→</Op>
        <Tile big={<Diamonds n={15} />} small="vinst" />
        <Tile big={<Diamonds n={10} />} small="oavgjort" />
        <Tile big={<Diamonds n={0} />} small="förlust" />
      </Row>
    ),
    line: "Peppe spelar direkt. Räknas inte i Duelligan.",
  },
  {
    title: "Duelligan",
    picture: (
      <Row>
        <Tile big="3+" small="Duells i veckan" />
        <Tile big="🏆 10" small="bästa får pris" />
        <Tile big="Sön" small="slutar 22:00" />
      </Row>
    ),
    line: "Veckans ranking av nettovinst mot andra spelare. Finns under Topplista.",
  },
];

export function DuellExplainer() {
  return (
    <ol className="flex flex-col gap-3">
      {SECTIONS.map((s, i) => (
        <li key={s.title} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <h3 className="flex items-center gap-2 font-display text-base font-bold">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">{i + 1}</span>
            {s.title}
          </h3>
          {s.picture}
          <p className="text-center text-sm">{s.line}</p>
          {s.steps && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-secondary">
              {s.steps.map((step) => <li key={step}>{step}</li>)}
            </ul>
          )}
          {s.more && (
            <details className="text-sm text-secondary">
              <summary className="min-h-9 cursor-pointer content-center text-center text-xs font-bold">Mer</summary>
              <p>{s.more}</p>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The "?" button for the Duell hub header, together with the panel it opens. */
export function DuellHelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Så funkar Duell" className="flex h-9 w-9 items-center justify-center rounded-full bg-raised text-sm font-bold">?</button>
      <Panel open={open} close={() => setOpen(false)} title="Så funkar Duell"><DuellExplainer /></Panel>
    </>
  );
}
