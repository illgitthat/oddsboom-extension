// ProphetX: prices are whole American odds; the trade slip has limit and market orders.
(globalThis.OddsboomSites ||= {}).prophetx = ({ OB, site, money, tickets, settings }) => {
  // A percentage like "26.74%" is +274 rounded; recover the odds it stands for.
  function exact(p) {
    const a = Math.round(p > 0.5 ? (100 * p) / (1 - p) : (100 * (1 - p)) / p);
    return p > 0.5 ? a / (a + 100) : 100 / (a + 100);
  }

  // A market-order slip: its footer says the fee comes out of Cost, or, failing that, it has no Price box.
  function isMarket(shell) {
    const note = shell?.querySelector("[data-slot=trade-slip-shell-disclaimer]")?.textContent;
    return note ? /deducted from your cost/i.test(note) : !!shell && !shell.querySelector("[data-slot=trade-slip-price-cell]");
  }

  // The slip's Cost and Payout fields; the readout and To-win box go under that row. Limit orders
  // have a Price box and charge the fee on top of Cost. Market orders take their price from the
  // selection row and, as the footer says ("Fees are deducted from your cost"), Cost includes the fee.
  function readTicket(row) {
    const [cost, payout] = row.querySelectorAll("[data-slot=trade-slip-stake-cell] input");
    if (!payout) return null;
    const shell = row.closest("[data-slot=trade-slip-shell]");
    const input = row.querySelector("[data-slot=trade-slip-price-cell] input");
    const priceEl = input || shell?.querySelector("[data-slot=trade-slip-selection-row]")?.lastElementChild;
    const shown = input ? input.value + (input.nextElementSibling?.textContent.trim() ?? "") : priceEl?.textContent.trim();
    const parsed = shown && OB.parse(shown, true);
    const price = parsed && (parsed.src === "pct" ? exact(parsed.p) : parsed.p);
    const stake = money(cost.value);
    if (isMarket(shell)) {
      // The full taker fee comes out of Cost; your tier pays part of it back. A big order walks the
      // book and the slip shows the worst level filled, so the fee is worked out from the average fill:
      // Cost = payout × (a + fee(a)).
      const paid = money(payout.value);
      let avg = price && paid > stake ? stake / paid : 0;
      for (let i = 0; avg && i < 4; i++) avg = stake / paid - site.fee(avg, { mode: "taker" });
      const back = avg ? (stake - paid * avg) * OB.pxBack(settings().pxTier) : 0;
      return { row, value: row, payout: payout.value, stake: stake - back, price: avg || price, priceEl, order: "taker" };
    }
    // The payout is the contracts bought; the fee (by the fee setting and tier) comes on top of their cost.
    const fee = price ? money(payout.value) * (OB.allIn(site, price, settings()) - price) : 0;
    return { row, value: row, payout: payout.value, stake: stake + (fee || 0), price, priceEl };
  }

  // Odds on prices you can trade at (price buttons, the order book and the slip) and on the
  // Price column of My Trades, not other trade history or rewards.
  const TRADABLE = "[data-slot=odds-button],[data-slot^=ladder-],[data-slot=trade-slip-shell],[data-slot=trade-row-price]";

  return {
    price(el, parsed) {
      if (!el.closest(TRADABLE)) return "";
      if (parsed.src !== "pct") return null;
      // A group's "Avg" price is a blend of fills, not one whole-odds price.
      const avg = el.closest("[data-slot=trade-row-price]")?.textContent.includes("Avg");
      // A market slip's price is the worst level the order reaches; the readout under Payout has the
      // odds for the whole order, so the price gets no badge of its own.
      if (isMarket(el.closest("[data-slot=trade-slip-shell]"))) return "";
      return OB.label(avg ? parsed : { ...parsed, p: exact(parsed.p) }, settings(), site);
    },
    ticket: () => tickets('//div[@data-slot="trade-slip-stake-row"]', readTicket),
  };
};
