// Crypto.com Predict: badges only on tradable prices, and the order slip.
(globalThis.OddsboomSites ||= {}).cryptocom = ({ OB, site, settings, money, tickets }) => {
  // The slip: contract quantity, "Estimated Total" (before fees) and "Return (If Correct)". The
  // price is total ÷ quantity, in whole cents.
  function readTicket(lbl) {
    const row = lbl.parentElement?.parentElement?.parentElement;
    const value = lbl.parentElement?.nextElementSibling?.firstElementChild;
    const n = money(value?.textContent);
    const p = Math.round((money(row?.previousElementSibling?.textContent.replace(/^\D+/, "")) / n) * 100) / 100;
    if (!(n > 0) || !(p > 0 && p < 1)) return null;
    return { row, value, stake: OB.takerCost(n, site, p, settings()), price: p, order: "taker" };
  }

  return {
    // Prices you can trade at sit in buttons and order book cells; chance displays, top-market
    // lists and chart legends don't.
    price: (el) => (el.closest("button") || el.matches('[class*="_cell"]') ? null : ""),
    ticket: () => tickets('//div[text()="Return (If Correct)"]', readTicket),
  };
};
