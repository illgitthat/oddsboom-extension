// Kalshi: maker fees per series, and the order ticket.
(globalThis.OddsboomSites ||= {}).kalshi = ({ OB, site, settings, money, cached, refresh, tickets, DAY }) => {
  // Kalshi charges makers only on some series; look each series up once a day.
  const MAKER_CACHE = "kalshiMakerFees";
  let makerFees = {}; // series -> [hasMakerFees, fetchedAt]
  const fetching = new Set();
  const seriesOf = new WeakMap();

  function seriesFor(el) {
    // React reuses nodes across markets, so a cached series holds only on the same page.
    const hit = seriesOf.get(el);
    if (hit?.path === location.pathname) return hit.series;
    let series = null;
    // Nearest ancestor that links to exactly one series (a market card).
    for (let a = el.parentElement, i = 0; a && i < 8 && !series; a = a.parentElement, i++) {
      const found = new Set();
      for (const link of a.querySelectorAll('a[href*="/markets/"]')) found.add(OB.kalshiSeries(link.getAttribute("href")));
      if (found.size > 1) break;
      if (found.size === 1) series = [...found][0];
    }
    series ||= OB.kalshiSeries(location.pathname);
    seriesOf.set(el, { path: location.pathname, series });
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

  // The order ticket around el: the nearest ancestor holding a Buy/Sell tab list.
  function ticketOf(el) {
    for (let a = el.parentElement, i = 0; a && i < 12; a = a.parentElement, i++) {
      const tab = a.querySelector('[role="tablist"] [aria-selected="true"]');
      if (tab) return /^(Buy|Sell)$/.test(tab.textContent.trim()) ? { root: a, side: tab.textContent.trim() } : null;
    }
    return null;
  }

  // The ticket: Kalshi's fee-inclusive payout, the stake that buys it (Dollars: the amount typed;
  // Shares and Limit: the cost shown) and the listed price (the selected side or the limit).
  function readTicket(lbl) {
    const holdsValue = (r) => !r.lastElementChild.contains(lbl) && /^\$/.test(r.lastElementChild.textContent);
    let row = lbl.parentElement;
    for (let i = 0; row && !holdsValue(row); i++) row = i < 2 ? row.parentElement : null;
    const t = row && ticketOf(row);
    if (!t) return null;
    const value = row.lastElementChild.firstElementChild || row.lastElementChild;
    if (t.side !== "Buy") return { row, value };
    const mode = t.root.querySelector('button[aria-haspopup="menu"]')?.textContent.trim();
    const priceEl = t.root.querySelector('button[aria-pressed="true"]');
    const limit = t.root.querySelector('input[aria-label="Limit price"]')?.value;
    const price = mode === "Limit" ? parseFloat(limit) / 100 : priceEl && OB.parse(priceEl.textContent)?.p;
    const cost = document.evaluate('.//span[text()="Cost"]', t.root, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
      .singleNodeValue?.parentElement.nextElementSibling;
    const dollars = mode === "Dollars";
    const stake = money(dollars ? t.root.querySelector("input")?.value : cost?.textContent);
    // To win gives a dollar stake, which only fits a market order in dollars: always a taker.
    return { row, value, stake, price, priceEl, toWin: dollars, order: dollars ? "taker" : undefined };
  }

  // A table cell's column heading and its row's first cell.
  const column = (el) => {
    const td = el.closest("td");
    const head = td?.closest("table").tHead?.rows[0]?.cells[td.cellIndex]?.textContent;
    return head ? `${head}|${td.parentElement.cells[0].textContent}` : "";
  };

  return {
    ready: cached(MAKER_CACHE, {}).then((m) => (makerFees = m)),
    context: (el) => (settings().fees === "maker" ? { makerFees: chargesMakers(seriesFor(el)) } : {}),
    price(el, parsed) {
      // Perps, funding rates and prices in social posts aren't contracts you can trade here.
      if (location.pathname.startsWith("/perps") || el.closest("[data-post-root]")) return "";
      const label = el.previousElementSibling?.textContent.trim();
      // The ticket's "Odds 93% chance" already includes the fee; sell prices aren't buy odds.
      if (label === "Odds" || label === "Sell") return "";
      if (label === "Average price" && ticketOf(el)?.side === "Sell") return "";
      // Order book bids: a buy there rests, so only maker odds apply.
      const row = el.parentElement?.parentElement?.parentElement;
      if (row?.getAttribute("style")?.includes("green") && settings().fees !== "maker") return "";
      const col = column(el);
      if (/^[^|]*Allocation|\|Sold/.test(col)) return "";
      // Portfolio average prices already include the fees paid.
      if (/^[^|]*Avg price/.test(col)) return OB.label(parsed, { ...settings(), fees: "off" }, site);
      return null;
    },
    ticket: () => tickets('//span[text()="Max payout" or text()="Payout"]', readTicket),
  };
};
