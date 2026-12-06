import { useState } from "react";
import { Panel } from "./CreateDuell";

/**
 * Copy for "Så funkar Duell". Terms and numbers follow GLOSSARY.md and server/duell/rules.mjs:
 * Insats min 5, 24 h per round, 48 h Utmaning expiry, Botduell 10 in / 12 back,
 * at most 5 Öppna utmaningar and 5 Duells in progress.
 */
const SECTIONS: { title: string; body: string }[] = [
  {
    title: "Så spelas en Duell",
    body: "Duellen har fem rundor. Varje runda vänds ett Poängkort värt 1 till 5 poäng. Ni väljer hemligt varsitt Spelkort, sedan visas båda. Det högsta Spelkortet tar poängen. Är de lika får ingen dem. Flest poäng efter fem rundor vinner.",
  },
  {
    title: "Din Lineup",
    body: "Du väljer själv fem olika Kort ur din samling, ett för varje Spelkort 1 till 5. Siffran är styrkan: 5 slår 4, och så vidare. Du spelar varje Spelkort en gång per Duell, så tänk på när du spelar ditt starkaste. Motståndaren ser inte din Lineup förrän Duellen har börjat.",
  },
  {
    title: "Rariteten spelar ingen roll",
    body: "Ett vanligt Kort på plats 5 slår ett legendariskt på plats 4. Korten är bara utseendet, så lägg det du tycker är snyggast var du vill. Du kan byta Lineup när du vill, även mitt i en Duell. Rundor som redan är spelade behåller det Kort som visades då.",
  },
  {
    title: "Du förlorar aldrig några Kort",
    body: "Det är Diamanter som står på spel, aldrig Kort. Din samling och din Lineup är alltid orörda. Byter du bort ett Kort som ligger i din Lineup blir platsen tom: fyll den innan du skapar, tar eller accepterar en utmaning eller startar en Botduell. Duells som redan pågår fortsätter som vanligt.",
  },
  {
    title: "Insats och utmaningar",
    body: "Tryck Skapa duell, välj Insats (minst 5 💎, ingen övre gräns) och sedan om utmaningen ska vara en Öppen utmaning som vem som helst kan ta, eller en Utmaning till en spelare. Insatsen reserveras först när du har valt vem och kommer tillbaka om utmaningen avböjs, avbryts eller går ut efter 48 timmar. Du kan avbryta, men inte ändra vem den gäller: skapa en ny i stället. Du kan ha högst 5 Öppna utmaningar ute och högst 5 Duells pågående. Vinnaren tar båda Insatserna, och blir det oavgjort får båda tillbaka sin.",
  },
  {
    title: "Tid",
    body: "Du har 24 timmar på dig att spela varje runda. Hinner du inte förlorar du Duellen, men missar ni båda tiden blir det oavgjort och ni får tillbaka er Insats.",
  },
  {
    title: "Botduell mot Peppe",
    body: "Vill du öva eller spela direkt kan du ta en Botduell: Insatsen är alltid 10 💎 och du får 12 tillbaka om du vinner. Blir det oavgjort får du tillbaka Insatsen. Peppe spelar direkt, och Botduellen räknas inte i Duelligan.",
  },
  {
    title: "Duelligan",
    body: "Veckans ranking av nettovinst i Duells mot andra spelare. Du behöver minst 3 avgjorda Duells den veckan, och de 10 bästa får pris när veckan slutar söndag 22:00. Duelligan hittar du under Topplista.",
  },
];

export function DuellExplainer() {
  return (
    <ol className="flex flex-col gap-3">
      {SECTIONS.map((s, i) => (
        <li key={s.title} className="flex gap-3 rounded-2xl bg-surface p-4">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-extrabold text-on-accent">{i + 1}</span>
          <span>
            <b className="block font-display text-base">{s.title}</b>
            <span className="text-sm text-secondary">{s.body}</span>
          </span>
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
