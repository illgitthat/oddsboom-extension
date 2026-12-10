# Oddsboom - Prediction Market Odds Conversion + Sportsbook Tweaks

American odds, fees included, next to every price on prediction markets.

<p>
  <img src="docs/kalshi-board.png" width="440" alt="Kalshi game cards with after-fee American odds next to each price">
  <img src="docs/kalshi-ticket.png" width="300" alt="Kalshi ticket: $100 pays $154.71, −183 after fees, fee $2.53; to win $100 risk $182.76">
</p>

On an order ticket it shows the real odds and fee from the site's own payout, and **To win $** gives the stake for a target profit.

| | Board | Ticket |
|---|---|---|
| Novig | <img src="docs/novig-board.png" width="380"> | <img src="docs/novig-ticket.png" width="230"> |
| Polymarket US | <img src="docs/polymarketus-board.png" width="380"> | <img src="docs/polymarketus-ticket.png" width="230"> |
| ProphetX | <img src="docs/prophetx-board.png" width="380"> | <img src="docs/prophetx-ticket.png" width="230"> |

Also on Robinhood, Fanatics Markets, Crypto.com, OG, Onyx Odds and Polymarket. On DraftKings and Caesars it shows your max stake.

Display only: it never places or changes an order.

## Install

1. [Download oddsboom.zip](https://github.com/illgitthat/oddsboom-extension/releases/download/latest/oddsboom.zip) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.

<img src="docs/install.png" width="560" alt="chrome://extensions with Developer mode on and Load unpacked highlighted">

<img src="docs/update-notice.png" width="240" align="right" alt="Popup with an update notice: v2.5.0 is available, what's new and a Download button">

**Updates:** Oddsboom checks GitHub every 12 hours. When a new version is out, the toolbar icon shows **NEW** and the popup lists what changed ([CHANGELOG](CHANGELOG.md)) with a download link. Unzip it over the same folder and click ↻ on Oddsboom in `chrome://extensions`. Your settings stay.

<br clear="right">

<img src="docs/popup.png" width="240" align="right" alt="Settings popup">

## Settings

Click the toolbar icon to pick odds formats, taker / maker / no fees, sites, and your Polymarket US and ProphetX tiers.

<details>
<summary>Fees</summary>

| Venue | Taker | Maker |
|---|---|---|
| Kalshi | 7% × p(1−p) | 1.75% × p(1−p) on series that charge makers |
| Polymarket US | 11 / 10 / 9 / 6.95% × p(1−p) by 30-day volume | free |
| Novig | 3% × p(1−p) pregame, 6% live and futures, UFC winners free pregame | free |
| ProphetX | 2.5% × p(1−p), less your tier's fees back | 1% × p(1−p), less your tier's fees back |
| Robinhood | 2¢ a contract | same |
| Fanatics Markets | its per-contract table, up to 2¢ | same |
| Crypto.com, OG | 7% × p(1−p) | 1.75% × p(1−p) |
| Onyx Odds | none published | |

</details>

<br clear="right">

## Develop

```sh
node --test
```

`odds/core.js` has the parsing, fee models and odds math. `odds/content.js` tags each price with
`data-ob` and `odds/odds.css` draws the badge with `::after`; `odds/sites/*.js` hold each site's
page rules and ticket readers. `limits/` reads the sportsbooks' bet responses. `update/` checks GitHub releases for a newer version.
