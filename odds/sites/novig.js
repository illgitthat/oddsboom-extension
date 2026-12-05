// Novig: fee rates, live vs pregame per event, and the order slip.
(globalThis.OddsboomSites ||= {}).novig = ({ OB, ATTR, settings, money, cached, refresh, tickets, DAY }) => {
  // Rates from Novig's public fee config, refreshed daily. Market types with their own rate
  // (season and award markets) are futures.
  const RATES_CACHE = "novigRates";
  let rates = OB.NOVIG_RATES;
  let futures = new Set();
  async function loadRates() {
    const hit = await cached(RATES_CACHE, null);
    if (hit) [rates, futures] = [hit.rates, new Set(hit.futures)];
    if (hit && Date.now() - hit.t < DAY) return;
    fetch("https://api.novig.us/nbx/v1/fees/config")
      .then((r) => r.json())
      .then((config) => {
        const next = OB.novigRates(config);
        if (!next) return;
        rates = next;
        futures = new Set(Object.keys(config.exchange.preGame.marketTypeOverrides || {}));
        chrome.storage.local.set({ [RATES_CACHE]: { rates, futures: [...futures], t: Date.now() } });
        refresh();
      })
      .catch(() => {});
  }

  // An event page's header status covers every market in its screen. Checked once a second.
  let page = { t: 0 };
  function eventPage() {
    if (Date.now() - page.t < 1000) return page;
    page = { t: Date.now() };
    // Pages you left stay in the DOM, hidden.
    const league =
      location.pathname.startsWith("/event-markets/") &&
      [...document.querySelectorAll('[data-testid="league-dropdown-trigger"]')].find((t) => t.offsetParent);
    let header = league;
    while (header && !OB.novigStatus(header.textContent)) header = header.parentElement;
    if (header) {
      const v = OB.novigStatus(header.textContent);
      Object.assign(page, { screen: header.parentElement, v: v === "many" ? "future" : v, mma: /^MMA\b/.test(league.textContent) });
    }
    return page;
  }

  // The event's status line ("Q2 2:04" or "Today 9:35 PM") in the nearest ancestor that holds
  // exactly one, else the event page's header. Without one: futures (Yes/No or a standings
  // "Champion" cell), everything on the live page, and otherwise unknown (null). Ancestors are
  // cached for 10 s.
  const statusOf = new WeakMap();
  function eventStatus(el) {
    const type = /^outcome-\d+-([A-Z0-9_]+)-/.exec(el.closest('[data-testid^="outcome-"]')?.dataset.testid)?.[1];
    if (futures.has(type)) return "future";
    const pg = eventPage();
    const now = Date.now();
    let yesNo = false;
    let st = null;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (a === pg.screen) {
        st = pg.v;
        break;
      }
      let hit = statusOf.get(a);
      if (!hit || now - hit.t > 1e4) {
        const text = a.textContent;
        statusOf.set(a, (hit = { t: now, v: OB.novigStatus(text), yn: text.length < 400 && /Yes.*No/s.test(text) }));
      }
      yesNo ||= hit.yn;
      if (hit.v === "many" && pg.screen?.contains(a)) continue;
      if (hit.v === "many") break;
      if (hit.v) {
        st = hit.v;
        break;
      }
    }
    if (!st) {
      // Player prop buttons are labeled like "Cole Caufield 1+ Player Goals, Yes, 39.0%".
      const label = el.closest("button")?.getAttribute("aria-label") || "";
      if (/, Champion, /.test(label) || (yesNo && !/\d\+ /.test(label))) return "future";
      return location.pathname === "/trading/live" ? "live" : null;
    }
    // UFC is free pregame on the fight winner only.
    if (st === "ufc" || (st === "pre" && (pg.mma || location.pathname === "/trading/ufc"))) {
      const winner = type ? type === "MONEY" : !/[OU] \d|[+-]\d/.test(el.closest("button,[tabindex]")?.textContent);
      return winner ? "ufc" : "pre";
    }
    return st;
  }
  const memo = new WeakMap();
  function statusFor(el) {
    const hit = memo.get(el);
    if (hit && Date.now() - hit.t < 1000) return hit.v;
    const v = eventStatus(el);
    memo.set(el, { t: Date.now(), v });
    return v;
  }

  // The slip's own price follows its Take/Make toggle.
  const slipOrder = (el) =>
    el.closest('[data-testid^="order-odds-input"]') &&
    (document.querySelector('[data-testid="take-make-selector-make"]')?.getAttribute("aria-pressed") === "true" ? "maker" : "taker");

  // Only prices you can click to trade: not P&L, positions, chart labels or past orders. Novig
  // quotes prices to a tenth ("63.0%"); whole percents ("63%") are chances.
  function price(el, parsed) {
    const order = slipOrder(el);
    const chance = parsed.src === "pct" && !/\.\d/.test(el.textContent);
    if (!order && (chance || !el.closest("button,[tabindex]") || el.closest('[data-testid="order-detail"]'))) return "";
    const fees = settings().fees;
    const taker = fees !== "off" && (order ? order === "taker" : fees === "taker");
    return taker && !statusFor(el) ? "" : null;
  }

  // The slip: the odds field, the "$" amount field and "Payout:" then the fee-inclusive payout.
  // A parlay ("4.64x") has its own fee, so it gets no readout.
  function readTicket(lbl) {
    const row = lbl.parentElement?.parentElement;
    const leaf = (root, test) => [...(root?.querySelectorAll("div") || [])].find((d) => !d.childElementCount && test(d.textContent));
    const value = leaf(row, (t) => /^\$[\d,.]+$/.test(t));
    const ODDS = '[data-testid^="order-odds-input"]';
    let item = row;
    for (let i = 0; i < 8 && item && !item.querySelector(ODDS); i++) item = item.parentElement;
    const odds = item?.querySelector(ODDS);
    if (!odds || odds.dataset.testid.endsWith("-undefined")) {
      if (row?.nextElementSibling?.tagName === "OB-TOWIN") row.nextElementSibling.remove();
      return { row, value };
    }
    const priceEl = odds.querySelector(`[${ATTR}]`);
    return {
      row,
      value,
      stake: money(item.querySelector('[data-testid^="order-amount-input"]')?.textContent),
      price: priceEl ? OB.parse(priceEl.textContent, true)?.p : null,
      priceEl,
    };
  }

  return {
    ready: loadRates(),
    price,
    context: (el) => {
      const order = slipOrder(el);
      return order || settings().fees === "taker" ? { order, novig: statusFor(el), rates } : {};
    },
    ticket: () => tickets('//div[text()="Payout:"]', readTicket),
  };
};
