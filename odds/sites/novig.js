// Novig: fee rates, live vs pregame per event, and the order slip.
(globalThis.OddsboomSites ||= {}).novig = ({ OB, ATTR, settings, money, cached, refresh, tickets, DAY }) => {
  // Rates from Novig's public fee config, refreshed daily.
  const RATES_CACHE = "novigRates";
  let rates = OB.NOVIG_RATES;
  async function loadRates() {
    const hit = await cached(RATES_CACHE, null);
    if (hit) rates = hit.rates;
    if (hit && Date.now() - hit.t < DAY) return;
    fetch("https://api.novig.us/nbx/v1/fees/config")
      .then((r) => r.json())
      .then((config) => {
        const next = OB.novigRates(config);
        if (!next) return;
        rates = next;
        chrome.storage.local.set({ [RATES_CACHE]: { rates, t: Date.now() } });
        refresh();
      })
      .catch(() => {});
  }

  // The event's status line ("Q2 2:04" or "Today 9:35 PM") in the nearest ancestor that holds
  // exactly one. No status anywhere above, with Yes/No outcomes, means a futures market.
  // Cached per ancestor for 10 s.
  const statusOf = new WeakMap();
  function eventStatus(el) {
    const now = Date.now();
    let yesNo = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      let hit = statusOf.get(a);
      if (!hit || now - hit.t > 1e4) {
        const text = a.textContent;
        statusOf.set(a, (hit = { t: now, v: OB.novigStatus(text), yn: text.length < 400 && /Yes.*No/s.test(text) }));
      }
      yesNo ||= hit.yn;
      if (hit.v === "many") return yesNo ? "future" : "pre";
      if (hit.v) return hit.v;
    }
    return "future";
  }

  // The slip: "$" then the typed amount, and "Payout:" then the fee-inclusive payout.
  function readTicket(lbl) {
    const row = lbl.parentElement?.parentElement;
    const leaf = (root, test) => [...(root?.querySelectorAll("div") || [])].find((d) => !d.childElementCount && test(d.textContent));
    const value = leaf(row, (t) => /^\$[\d,.]+$/.test(t));
    let item = row;
    for (let i = 0; i < 6 && item && !item.querySelector(`[${ATTR}]`); i++) item = item.parentElement;
    const priceEl = item?.querySelector(`[${ATTR}]`);
    const dollar = leaf(item, (t) => t === "$");
    return {
      row,
      value,
      stake: money(dollar?.parentElement?.nextElementSibling?.textContent),
      price: priceEl ? OB.parse(priceEl.textContent, true)?.p : null,
      priceEl,
    };
  }

  return {
    ready: loadRates(),
    context: (el) => (settings().fees === "taker" ? { novig: eventStatus(el), rates } : {}),
    ticket: () => tickets('//div[text()="Payout:"]', readTicket),
  };
};
