// Polymarket US: the order ticket, and no badges on percent changes.
(globalThis.OddsboomSites ||= {}).polymarketus = ({ OB, site, settings, money, tickets }) => {
  // Animated figures carry a hidden strip of digits until they settle.
  const settled = (el) => el && !el.querySelector('[aria-hidden="true"]');

  // The ticket's "To win" row holds the payout, fee already taken out of the stake. Market orders:
  // stake is the amount typed, price the "Odds 74%" next to the label. Limit orders: stake is the
  // fee-inclusive "Cost", price the limit price.
  function readTicket(lbl) {
    const row = lbl.parentElement?.parentElement;
    const value = row?.lastElementChild;
    if (!value || value === lbl.parentElement) return null;
    if (!settled(value)) return { row, value }; // hide the readout until the payout settles
    let box = row;
    let input = null;
    for (let i = 0; i < 10 && box && !(input = box.querySelector("[data-trade-amount-input], input[aria-label^='Limit price']")); i++) {
      box = box.parentElement;
    }
    if (!input) return null;
    const odds = lbl.parentElement.querySelector('button[aria-label^="Odds"]');
    if (odds) {
      // Contracts come in hundredths, so a cent or so of the amount goes unspent; count what is.
      const price = OB.parse(odds.getAttribute("aria-label").slice(5))?.p;
      const typed = money(input.value);
      const spent = price ? OB.takerCost(money(value.textContent), site, price, settings()) : NaN;
      return { row, value, stake: Math.abs(spent - typed) < 0.015 ? spent : typed, price, priceEl: odds, order: "taker" };
    }
    const cost = [...box.querySelectorAll("button")].find((b) => b.textContent === "Cost")?.parentElement?.parentElement?.parentElement?.lastElementChild;
    const price = parseFloat(input.value) / 100;
    if (!settled(cost)) return { row, value };
    return { row, value, stake: money(cost.textContent), price: price > 0 && price < 1 ? price : null, priceEl: input };
  }

  return {
    price(el) {
      if (el.closest('[data-polykit-slot*="change"], [data-direction]')) return ""; // 24h changes
      // Chart labels sit against the axis: put the odds under the price.
      if (el.closest(".absolute.pointer-events-none") && !el.closest("[data-polykit-slot]")) el.setAttribute("data-ob-stack", "");
      return null;
    },
    ticket: () => tickets('//p[text()="To win"] | //span[text()="To win"]', readTicket),
  };
};
