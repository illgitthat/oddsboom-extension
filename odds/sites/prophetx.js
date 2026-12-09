// ProphetX: prices are whole American odds, and the trade slip's Cost is before the fee.
(globalThis.OddsboomSites ||= {}).prophetx = ({ OB, site, money, tickets, settings }) => {
  // A percentage like "26.74%" is +274 rounded; recover the odds it stands for.
  function exact(p) {
    const a = Math.round(p > 0.5 ? (100 * p) / (1 - p) : (100 * (1 - p)) / p);
    return p > 0.5 ? a / (a + 100) : 100 / (a + 100);
  }

  // The slip's Cost, Price and Payout fields; the readout and To-win box go under that row.
  function readTicket(row) {
    const [cost, payout] = row.querySelectorAll("[data-slot=trade-slip-stake-cell] input");
    if (!payout) return null;
    const priceEl = row.querySelector("[data-slot=trade-slip-price-cell] input");
    const parsed = priceEl && OB.parse(priceEl.value + (priceEl.nextElementSibling?.textContent.trim() ?? ""), true);
    const price = parsed && (parsed.src === "pct" ? exact(parsed.p) : parsed.p);
    // The payout is the contracts bought; the fee (by the fee setting and tier) comes on top of their cost.
    const fee = price ? money(payout.value) * (OB.allIn(site, price, settings()) - price) : 0;
    return { row, value: row, payout: payout.value, stake: money(cost.value) + (fee || 0), price, priceEl };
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
      return OB.label(avg ? parsed : { ...parsed, p: exact(parsed.p) }, settings(), site);
    },
    ticket: () => tickets('//div[@data-slot="trade-slip-stake-row"]', readTicket),
  };
};
