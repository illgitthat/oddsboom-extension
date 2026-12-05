// Fanatics Markets: badges only on tradable prices, and the order slip.
(globalThis.OddsboomSites ||= {}).fanatics = ({ OB, site, settings, tickets }) => {
  // Tradable prices render in odds-value slots; outcome names ("0.4%") and bar labels don't.
  const PRICE = '[data-slot="odds-value"]';
  // Animated numbers keep their value in aria-label; the text holds every digit strip.
  const shown = (el) => el?.querySelector("[aria-label]")?.getAttribute("aria-label") ?? el?.textContent ?? "";

  // The slip: "Price" box, then "Potential payout $100 → $172.41" or "If you're right, you'll get
  // $172.40". The payout is the contracts bought; the fee comes on top of their cost.
  function readTicket(lbl) {
    const box = lbl.parentElement?.parentElement;
    const priceEl = box?.parentElement?.querySelector(PRICE);
    const p = OB.parse(shown(priceEl))?.p;
    const payout = shown(box?.lastElementChild).split("→").pop();
    const n = parseFloat(payout.replace(/[$,\s]/g, ""));
    if (!p || !(n > 0)) return null;
    return { row: box.parentElement.parentElement, value: box, payout, stake: OB.takerCost(n, site, p, settings()), price: p, priceEl };
  }

  return {
    price: (el) => (el.closest(PRICE) ? null : ""),
    ticket: () => tickets('//span[text()="Potential payout" or starts-with(text(),"If you")]', readTicket),
  };
};
