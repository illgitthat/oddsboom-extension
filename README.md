# Oddsboom

A Chrome extension for people who bet on prediction markets and sportsbooks.

- **Odds everywhere.** Shows American (or decimal, or implied %) odds next to every price on
  Kalshi, Polymarket US, Novig, ProphetX, Robinhood, Fanatics Markets, Crypto.com (Predict), OG,
  Onyx Odds and Polymarket. Prices update live with the page.
- **Fees included.** Pick taker, maker or no fees and the odds are what you actually get:
  - Kalshi: taker 7% × p(1−p); maker 1.75% × p(1−p) only on series that charge makers
    (looked up from Kalshi's API once a day per series).
  - Polymarket US: taker 11%, 10%, 9% or 6.95% × p(1−p) by your 30-day volume (set it in the
    popup); makers free.
  - Novig: taker 3% × p(1−p) pregame, 6% live and on futures, UFC fights free pregame; makers
    free. Rates come from Novig's public fee config, and live vs pregame from the event's status
    line on the page.
  - ProphetX: 2% of winnings, taker or maker.
  - Robinhood: commission 10% × p(1−p) capped at 1¢ (5% with Gold, set in the popup), plus the
    exchange's 2% × p(1−p).
  - Fanatics Markets: its published per-contract table, up to 2¢.
  - Crypto.com and OG: taker 7% × p(1−p), maker 1.75% × p(1−p).
  - Onyx Odds publishes no fees.
- **Order tickets.** On Kalshi and Novig the payout shows the real after-fee odds and the fee in
  dollars, from the site's own stake and payout. A **To win $** box under it gives the stake
  that wins a target profit, with the site's fee rounding.
- **Sportsbook limits.** Shows your max stake on DraftKings, Caesars and Betway, and on Caesars
  adjusts the betslip to it (never submits).

Display only: it never places or changes an order. Click the toolbar icon to pick formats and
fees, turn sites on and off, or set your Polymarket US tier and Robinhood Gold.

Only standalone prices get odds (`55%`, `62¢`, `Yes 41¢`, `JAX - 40¢`). Text like `3.5% APY`,
`(2%)`, `-5.92%` or `$0.21` is left alone.

## Install

1. [Download oddsboom.zip](https://github.com/illgitthat/oddsboom-extension/releases/download/latest/oddsboom.zip) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json`).

## Develop

```sh
node --test   # parsing and odds math
```

`odds/core.js` holds the parsing, conversions and fee models. `odds/content.js` tags each price's
element with `data-ob`, and `odds/odds.css` draws the badge with `::after`, so prices get no
added nodes; the To-win box is the one element it adds, in its own shadow root. `limits/` runs in the page to read the sportsbooks' bet responses.

## Examples (sportsbook limits)

https://github.com/illgitthat/oddsboom-extension/assets/2256474/6b718b39-1b65-461f-833d-c7f2353bada6

https://github.com/illgitthat/oddsboom-extension/assets/2256474/65f42bb6-ab9a-460a-b531-377a5ce8dac4
