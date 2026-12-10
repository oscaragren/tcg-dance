# Peppelinos Bar

_Formerly "TCG Dance": a legacy name kept only in the repo and code. Players see Peppelinos Bar._

A Swedish web-based trading card game where players collect cards of real competitive bugg dance couples, open packs with diamonds, upgrade and trade cards.

## Language

### Cards

**Card**:
A distinct collectible depicting one dance couple, belonging to exactly one Collection and having one Rarity.
_Avoid_: Card type, design

**Copy**:
One owned or available instance of a Card; a player may hold several Copies of the same Card.
_Avoid_: Duplicate (use only for Copies beyond the first a player owns)

**Duplicate**:
Any Copy of a Card beyond the first one a player owns.
_Avoid_: Extra, spare

**Missing Card**:
A Card in a live Collection of which a player owns no Copies.
_Avoid_: Wanted card, wishlist

**Available for Trade**:
A Copy other players can find and ask for in Trades: by default every Duplicate, unless the player has set that Card to keep (Behåll).
_Avoid_: Listed, marked, vill byta (in English text)

**Rarity**:
The tier of a Card: Common, Rare, Epic, Legendary, Special, or Julkort. Fixed per Card. Special and Julkort sit outside the Upgrade ladder.
_Avoid_: Tier, level

**Special card**:
A Card of Rarity Special, of which only a single Copy exists in the whole game.

**Julkort**:
A Card of Rarity Julkort that Lucka 24 of the Julkalender gives one Copy of to every player who has opened every Lucka; a player who missed one gets Diamonds from Lucka 24 instead. There is a new one each year, belonging to that year's Christmas Collection. It can't be traded or given up in an Upgrade, and like a Special card it counts towards neither Collection progress, Achievements nor the Topplista.
_Avoid_: Christmas card, Special (it is not a Special card)

**Collection**:
A themed, released set of Cards (e.g. SM 2026) with its own Pack.
_Avoid_: Set, series, expansion

**BRR**:
Bugg & Rock'n'Roll, the Swedish Dancesport Federation's collective name for Bugg, Boogie Woogie, Lindy Hop, Dubbelbugg and Rock'n'Roll. Every Collection so far is BRR.

**Collection progress**:
How many of a Collection's Cards a player owns at least one Copy of, counted out of all its Cards except Special cards and Julkort; a Collection is completed when every other Card is owned.
_Avoid_: Completion rate, percentage

**Card pool**:
The finite, game-wide supply of Copies not yet owned by any player; Packs and Upgrades draw from it. Players can see how many Copies of each Rarity (Special included) remain in a Collection's Card pool, but not which individual Cards are left.
_Avoid_: Stock, deck

**Top-up**:
Adding new Rare and Epic Copies to a Collection's Card pool when too little of what remains is Rare or better.
_Avoid_: Refill, restock, reprint

**Maintenance mode**:
An admin switch that closes the game for players: every player route refuses and the web client shows "Vi uppdaterar" with the expected reopening time and a short note. Admin routes keep working.
_Avoid_: Downtime, lockdown

### Actions

**Pack**:
A purchasable bundle that yields a number of Copies drawn from a Collection's Card pool.
_Avoid_: Booster

**Upgrade**:
Giving up a fixed number of same-Rarity Copies from one Collection to receive one Copy of the next Rarity up. Any owned Copy can be given up (including an only Copy or a Card set to Behåll); the player picks them manually, with a button that suggests Duplicates.
_Avoid_: Combine, craft, fuse

**Trade**:
An exchange of Copies and/or Diamonds between two players. Diamonds a player offers leave their balance as soon as the Trade is sent and come back if it is declined, cancelled, countered or expires; Copies are not held and are only checked when the Trade is accepted.
_Avoid_: Swap, byte (in English text)

**Incoming Trade**:
A Trade proposed to a player that they have not yet accepted or declined. It is a decision about another player, so it is never mixed in with rewards and is only accepted after seeing exactly what is given and received.
_Avoid_: Pending trade, trade request

### Duell

**Duell**:
A five-round game between two players, played turn by turn, where the winner takes the loser's Insats. Each round a Poängkort is turned face up, both players secretly play one Spelkort, both are revealed, and the higher Spelkort takes the Poängkort's points; on equal Spelkort nobody does. Most points after five rounds wins, and a drawn Duell gives both Insatser back. A player who has not played within 24 hours of a round starting loses the Duell.
_Avoid_: Battle, match, Goofspiel (in Swedish UI text)

**Spelkort**:
One of the five slots of a player's Lineup, numbered 1 (weakest) to 5 (strongest), played exactly once per Duell. A Spelkort shows a Card from the player's Collection, but its strength is only its number: a template around the Card carries the number, so the Card's rarity and value never matter. Spelkort are not Cards.
_Avoid_: Card (a Card is always a collectible dance couple), a-e (the old letters)

**Lineup**:
The five different Cards a player has chosen, one for each Spelkort 1 to 5, kept on the Duell page and changeable at any time. It must be complete to create, accept or take an Utmaning or start a Botduell; a Card that leaves the Collection leaves an empty slot, which never stops a Duell already in progress. Every player starts with one made of their five most recently gained Cards. An opponent never sees it as a whole: they see the numbers, and a Card only once its Spelkort has been played. A round that has been played keeps the Card that was shown when it was played. Peppe gets five random Cards from the Card pool for each Botduell.
_Avoid_: Deck, hand

**Poängkort**:
One of the five face-up cards, worth 1 to 5 points, that decide what each round of a Duell is worth. Each is used once per Duell, in random order. Like Spelkort, they are not Cards.
_Avoid_: Prize card, worth card

**Insats**:
The Diamonds each player puts into a Duell: at least 5 and with no upper limit against another player, always 10 in a Botduell. They leave the player's balance as soon as they make or accept an Utmaning, and come back if it is cancelled, declined or expires. A Duell between players is zero-sum: no Diamonds are created or destroyed, they only move from loser to winner.
_Avoid_: Bet, wager, pot

**Utmaning**:
An offer of a Duell at a chosen Insats. It is created first, and then the creator chooses who gets it: it is either an Öppen utmaning or an Utmaning till en spelare. Its Insats is held only when that choice is made. It expires after 48 hours unanswered, and its creator can cancel it until then, but cannot change who it is for.
_Avoid_: Challenge request, invite

**Öppen utmaning**:
An Utmaning that is open for every other player to take; the first player to take it starts the Duell straight away. A player can have at most 5 out at once; Utmaningar till en spelare have no such limit.
_Avoid_: Lobby, open game, listing

**Utmaning till en spelare**:
An Utmaning sent to one specific player, who accepts or declines it.
_Avoid_: Riktad utmaning (in UI text)

**Botduell**:
A Duell against the bar's bot instead of another player, at a fixed Insats of 10 Diamonds. The bot has a Lineup like any player and picks its Spelkort at random and plays at once. A win pays back 15 Diamonds, a draw gives the Insats back, and a loss keeps it. Unlike a Duell between players it is not zero-sum, and it never counts towards Duelligan.
_Avoid_: AI game, practice match

**Duelligan**:
The weekly ranking of players by net Diamonds won in Duells against other players (Insatser won minus Insatser lost), counting each Duell in the week it finishes. Botduells don't count. Only players with at least 3 finished Duells that week are ranked, players still tied share the rank, and the top 10 win prizes when the week ends on Sunday at 22:00 Swedish time.
The standings list every ranked player, with the top 10 highlighted and the top 3 as gold, silver and bronze.
It is shown as its own tab on the Topplista page, next to the Card ranking, which is what Topplista alone means.
_Avoid_: Topplista (that is the Card ranking), leaderboard, league table

**Favorit**:
A player someone has bookmarked so they are easy to find and challenge. It is one-way and private: the other player is not told and does not have to agree.
_Avoid_: Friend, follower

### Economy

**Diamonds**:
The single in-game currency, earned daily and from Achievements and Chests, spent on Packs and Chests.
_Avoid_: Gems, coins

**Reserverade diamanter**:
Diamonds that have left a player's balance but are still tied to something unfinished: an Insats in an Utmaning or Duell in progress, or Diamonds offered in a pending Trade. They return or move on when that thing ends.
_Avoid_: Locked, frozen, escrow (in Swedish UI text)

**Chest**:
A container that pays out rewards. A bought Chest becomes collectable after a wait time; a Chest from a Lucka opens straight away. Its Cards only come from Collections whose Pack is on sale.
_Avoid_: Box, crate

**Legacy chest payout table**:
The pre-relaunch reward table (`v1`) that Chests bought before the relaunch keep paying from; Chests bought afterwards use the current table.
_Avoid_: Old chests, v1 chests

**Event**:
A time-limited period tied to a real-world competition, with rewards chosen per Event, such as boosted daily Diamonds, shorter Chest waits, a gift for logging in, or a Top-up.
_Avoid_: Campaign, promo

**Julkalender**:
The yearly advent calendar of 24 Luckor, one for each day from 1 to 24 December, open to every player. Players can see it, with every Lucka still shut, from 30 November. It is separate from Events and can run alongside them.
_Avoid_: Advent calendar, Christmas event (in Swedish UI text)

**Lucka**:
One day's hidden reward in the Julkalender. Its contents stay hidden until it is opened, and it can only be opened on its own day (midnight to midnight, Swedish time). A missed Lucka is gone, but later Luckor can still be opened.
_Avoid_: Door, day, hatch (in Swedish UI text)

**Achievement**:
A Collection milestone that a player can claim for a Diamond reward. Every Collection uses the same table (first Rare/Epic/Legendary, every Card of a Rarity, unique-Card counts, Full Collection), with Special cards and Julkort left out.

**Väntar på dig**:
The strip on Hem of rewards ready to collect (Chests, Achievements, Daily claim and so on). Only rewards belong here: nothing that involves another player, so an Incoming Trade never appears in it.
_Avoid_: Inbox, to-do list

**Daily claim**:
The once-per-day tap that collects a player's daily Diamonds; the day resets at midnight Swedish time.

**Streak**:
A 7-step track advanced by each Daily claim; missing a whole day resets it to the start, and the 7th step pays a bonus.
_Avoid_: Login streak, consecutive days

**Weekly goal**:
One of a small fixed set of tasks that resets every Monday and is claimed for a reward once done.
_Avoid_: Quest, mission, challenge

**Starter checklist**:
The one-time steps that guide a new player through the game, each claimable for Diamonds once done (UI: "Kom igång").
_Avoid_: Tutorial, onboarding quest

**Comeback gift**:
A one-off Diamond reward for a player returning after a long absence.
_Avoid_: Welcome-back bonus

**Topplista**:
The ranking of players shown to everyone, by points for unique Cards owned across all Collections (Common 1, Rare 5, Epic 10, Legendary 20; Special and Julkort left out); ties break on unique Legendary, then Epic, then Rare, and players still tied share the rank.
_Avoid_: Leaderboard (in Swedish UI text)

### Communication

**Announcement**:
A message from the game to all players, kept in the feed behind the bell and marked unseen until a player opens it.
_Avoid_: News, notice, post

**Hem banner**:
An Announcement's optional dismissible banner text, shown on Hem for the newest Announcement that has one until the player dismisses it; editing the text shows it again to everyone.
_Avoid_: Alert, popup

**"Det här är nytt" sheet**:
The one-time swipeable sheet shown to players who existed at the relaunch migration, explaining the new rules with personal lines (Achievement payout, cancelled Trades).
_Avoid_: Changelog, tutorial

**Relaunch migration**:
The one-off, idempotent script that moved every existing player to the new rules while the game was in Maintenance mode: cancel pending Trades, pay Achievement differences, carry over Streak positions, tag existing Chests with the Legacy chest payout table, fire the first Top-ups.
_Avoid_: Reset, wipe
