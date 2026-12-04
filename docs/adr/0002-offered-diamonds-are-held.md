# Offered Diamonds are held; offered Copies are not

The Duell holds each player's Insats as soon as they create or take an Öppen utmaning or Utmaning, so one balance can't back several Duells at once. Trades used to be promises checked only on acceptance. Under that model, a player could offer 50 Diamonds in a Trade, then put the same 50 into an Öppen utmaning, and the Trade would fail when the other player tried to accept it. We decided that Diamonds offered in a Trade are also held as soon as it is sent, and come back if it is declined, cancelled, countered or expires (after 7 days). The result is one rule for Diamonds: once offered, they're no longer yours to spend.

Copies offered in a Trade are still not held. Holding them would tie up Cards that players also want to use in Upgrades, and a Copy given away elsewhere still makes the Trade fail cleanly on acceptance. Diamonds a player *requests* are not held either, since the receiver hasn't agreed to anything.

## Considered Options

- **Keep Trades as promises and warn the player** when an Insats would leave a sent Trade unaffordable: rejected because it leaves two rules for Diamonds and still lets the receiver hit an error.
- **Hold Copies too**: rejected because it locks Cards out of Upgrades for up to 7 days.

## Consequences

- When this went live, pending Trades had their offered Diamonds held oldest first, and any Trade the sender could no longer cover was cancelled and announced.
- Trade expiry was only checked lazily, so a periodic sweep is now needed to return held Diamonds.
- Players' balances show the held amount ("reserverade") so held Diamonds don't look lost.
