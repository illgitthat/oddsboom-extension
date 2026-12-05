// Kalshi: maker fees per series, and the order ticket.
(globalThis.OddsboomSites ||= {}).kalshi = ({ OB, settings, money, cached, refresh, tickets, DAY }) => {
  // Kalshi charges makers only on some series; look each series up once a day.
  const MAKER_CACHE = "kalshiMakerFees";
  let makerFees = {}; // series -> [hasMakerFees, fetchedAt]
  const fetching = new Set();
  const seriesOf = new WeakMap();

  function seriesFor(el) {
    if (seriesOf.has(el)) return seriesOf.get(el);
    let series = null;
    // Nearest ancestor that links to exactly one series (a market card).
    for (let a = el.parentElement, i = 0; a && i < 8 && !series; a = a.parentElement, i++) {
      const found = new Set();
      for (const link of a.querySelectorAll('a[href*="/markets/"]')) found.add(OB.kalshiSeries(link.getAttribute("href")));
      if (found.size > 1) break;
      if (found.size === 1) series = [...found][0];
    }
    series ||= OB.kalshiSeries(location.pathname);
    seriesOf.set(el, series);
    return series;
  }

  function chargesMakers(series) {
    if (!series) return false;
    const hit = makerFees[series];
    if (hit && Date.now() - hit[1] < DAY) return hit[0];
    if (!fetching.has(series)) {
      fetching.add(series);
      fetch(`https://api.elections.kalshi.com/trade-api/v2/series/${series}`)
        .then((r) => r.json())
        .then(({ series: s }) => {
          makerFees[series] = [/maker/.test(s.fee_type), Date.now()];
          chrome.storage.local.set({ [MAKER_CACHE]: makerFees });
          refresh();
        })
        .catch(() => {})
        .finally(() => fetching.delete(series));
    }
    return hit ? hit[0] : false;
  }

  // The ticket: its selected Yes/No button, the dollar amount and Kalshi's fee-inclusive payout.
  function readTicket(lbl) {
    const row = lbl.parentElement?.parentElement?.parentElement;
    const value = row?.lastElementChild;
    if (!value || value.childElementCount) return null;
    const ticket = row.closest("[data-server-markup-identity]") || row.parentElement?.parentElement?.parentElement;
    const unit = ticket?.textContent.match(/\b(Dollars|Contracts)\b/i)?.[1];
    const priceEl = ticket?.querySelector('button[aria-pressed="true"], button[data-state="on"], button[aria-checked="true"]');
    const price = priceEl ? OB.parse(priceEl.textContent.replace(/\s*[+\-−]\d+$/, ""))?.p : null;
    const stake = /dollar/i.test(unit || "dollars") ? money(ticket?.querySelector("input")?.value) : NaN;
    return { row, value, stake, price, priceEl };
  }

  return {
    ready: cached(MAKER_CACHE, {}).then((m) => (makerFees = m)),
    context: (el) => (settings().fees === "maker" ? { makerFees: chargesMakers(seriesFor(el)) } : {}),
    // The ticket's "Odds 93% chance" already includes the fee: no badge.
    price: (el) => (el.previousElementSibling?.textContent.trim() === "Odds" ? "" : null),
    ticket: () => tickets('//span[text()="Max payout" or text()="Payout"]', readTicket),
  };
};
