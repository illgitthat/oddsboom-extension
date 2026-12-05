// Tags each price's element with data-ob="<converted odds>"; odds.css draws it via ::after.
// No nodes are inserted, so React stays happy and our writes never re-trigger the observer.
(() => {
  const OB = globalThis.Oddsboom;
  const site = OB.siteFor(location.hostname);
  if (!site) return;
  document.documentElement.dataset.obSite = site.id;

  const ATTR = "data-ob";
  const STACK = "data-ob-stack";
  const SLIP = "data-ob-slip"; // after-fee readout on an order ticket
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION", "TITLE"]);
  // Labels that make a lone percentage something other than a price.
  const CONTEXT_RE = /\b(apy|interest|return|change|fees?|rewards?|vol|volume|24h)\b|in 24 hours/i;
  // A column of only percentages is a chart axis.
  const AXIS_RE = /^(?:\s*\d{1,3}%){3,}\s*$/;
  // Cheap pre-filter before touching the element.
  const MAYBE = site.american ? /[%¢]|^\s*[+\-−]\d{3}/ : /[%¢]/;

  let settings = OB.DEFAULTS;
  let observer = null;
  const onPath = () => !site.path || site.path.test(location.pathname);

  // Text a reader sees: animated counters keep a hidden strip of every digit next to the value.
  const HIDDEN = '[aria-hidden="true"]';
  function visibleText(el) {
    if (!el.querySelector(HIDDEN)) return el.textContent;
    let out = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) =>
      n.nodeType === Node.ELEMENT_NODE && n.matches(HIDDEN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    );
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeType === Node.TEXT_NODE) out += n.nodeValue;
    return out;
  }

  function evaluate(el) {
    if (!el || SKIP_TAGS.has(el.tagName) || el instanceof SVGElement || !onPath()) return;
    const parsed = OB.parse(visibleText(el), site.american);
    let text = "";
    if (parsed && !inExcludedContext(el)) {
      text = hooks.price?.(el, parsed) ?? OB.label(parsed, settings, site, feeContext?.(el));
    }
    if (text) {
      const prev = el.getAttribute(ATTR);
      if (prev === text) return;
      el.setAttribute(ATTR, text);
      if (prev === null) queueFitCheck(el);
    } else if (el.hasAttribute(ATTR)) {
      el.removeAttribute(ATTR);
    }
  }

  // Badges that overflow a fixed-width cell go under the price instead. One batched layout read.
  let fitQueue = [];
  function queueFitCheck(el) {
    if (fitQueue.push(el) === 1) setTimeout(checkFit, 50);
  }
  function checkFit() {
    const overflowing = fitQueue.filter((el) => el.isConnected && overflowsCell(el));
    fitQueue = [];
    for (const el of overflowing) el.setAttribute(STACK, "");
  }
  function overflowsCell(el) {
    for (let i = 0; i < 4 && el; i++, el = el.parentElement) {
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        return !/auto|scroll/.test(getComputedStyle(el).overflowX);
      }
    }
    return false;
  }

  function inExcludedContext(el) {
    const parent = el.parentElement;
    if (!parent) return false;
    const ctx = parent.childElementCount < 8 ? parent.textContent : "";
    if (ctx.length < 120 && CONTEXT_RE.test(ctx)) return true;
    const grand = parent.parentElement;
    return AXIS_RE.test(ctx) || (!!grand && grand.childElementCount < 12 && AXIS_RE.test(grand.textContent));
  }

  // --- Per-price fee context -------------------------------------------------------------

  const DAY = 864e5;
  const cached = (key, fallback) =>
    new Promise((ok) => chrome.storage.local.get(key, (s) => ok(s[key] || fallback)));

  // Kalshi charges makers only on some series; look each series up once a day.
  const MAKER_CACHE = "kalshiMakerFees";
  let makerFees = {}; // series -> [hasMakerFees, fetchedAt]
  const fetching = new Set();
  const seriesOf = new WeakMap();

  function kalshiSeries(el) {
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

  function kalshiMakerFees(series) {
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

  // Novig: rates from its public fee config, refreshed daily.
  const NOVIG_CACHE = "novigRates";
  let novigRates = OB.NOVIG_RATES;
  async function loadNovigRates() {
    const hit = await cached(NOVIG_CACHE, null);
    if (hit) novigRates = hit.rates;
    if (hit && Date.now() - hit.t < DAY) return;
    fetch("https://api.novig.us/nbx/v1/fees/config")
      .then((r) => r.json())
      .then((config) => {
        const rates = OB.novigRates(config);
        if (!rates) return;
        novigRates = rates;
        chrome.storage.local.set({ [NOVIG_CACHE]: { rates, t: Date.now() } });
        refresh();
      })
      .catch(() => {});
  }

  // Novig: the event's status line ("Q2 2:04" or "Today 9:35 PM") in the nearest ancestor that
  // holds exactly one. No status anywhere above, with Yes/No outcomes, means a futures market.
  // Cached per ancestor for 10 s.
  const statusOf = new WeakMap();
  function novigEvent(el) {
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

  const feeContext = {
    kalshi: (el) => (settings.fees === "maker" ? { makerFees: kalshiMakerFees(kalshiSeries(el)) } : {}),
    novig: (el) => (settings.fees === "taker" ? { novig: novigEvent(el), rates: novigRates } : {}),
  }[site.id];

  // --- Order tickets -----------------------------------------------------------------------

  const money = (s) => parseFloat((s || "").replace(/[$,\s]/g, ""));

  // Kalshi's ticket "Odds 93% chance" already includes the fee, so it gets no badge. The payout
  // row shows the real after-fee odds and fee from Kalshi's own stake and payout instead.
  function kalshiTicketPrice(el) {
    const label = el.previousElementSibling?.textContent.trim();
    return label === "Odds" ? "" : null;
  }
  // Each ticket on the page: its payout label (XPath) and a reader returning the row to put the
  // To-win box after, the payout element, the stake, the listed price and the price's element.
  function tickets(xpath, read) {
    const found = document.evaluate(xpath, document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < found.snapshotLength; i++) {
      const t = read(found.snapshotItem(i));
      if (!t?.value) continue;
      const text = settings.fees === "off" ? "" : OB.slip(t.stake, money(t.value.textContent), t.price, settings);
      if (text) t.value.setAttribute(SLIP, text);
      else t.value.removeAttribute(SLIP);
      if (t.price) toWinBox(t.row, t.price, feeContext?.(t.priceEl), t.value);
    }
  }

  function kalshiTicket(lbl) {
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

  // Novig's slip: "$" then the typed amount, and "Payout:" then the fee-inclusive payout.
  function novigTicket(lbl) {
    const row = lbl.parentElement?.parentElement;
    const value = [...(row?.querySelectorAll("div") || [])].find((d) => !d.childElementCount && /^\$[\d,.]+$/.test(d.textContent));
    let item = row;
    for (let i = 0; i < 6 && item && !item.querySelector(`[${ATTR}]`); i++) item = item.parentElement;
    const priceEl = item?.querySelector(`[${ATTR}]`);
    const dollar = [...(item?.querySelectorAll("div") || [])].find((d) => !d.childElementCount && d.textContent === "$");
    return {
      row,
      value,
      stake: money(dollar?.parentElement?.nextElementSibling?.textContent),
      price: priceEl ? OB.parse(priceEl.textContent, true)?.p : null,
      priceEl,
    };
  }

  // "To win $" box under a ticket: the stake that wins a target profit at the ticket's price,
  // fees included. Shadow DOM keeps the site's styles and keyboard shortcuts out.
  const TO_WIN = "toWin";
  let toWin = "";
  cached(TO_WIN, "").then((v) => (toWin = v));
  function toWinBox(anchor, price, ctx, colorFrom) {
    let host = anchor.nextElementSibling;
    if (host?.tagName !== "OB-TOWIN") {
      host = document.createElement("ob-towin");
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>
        :host { display: block; flex: 1 0 100%; align-self: stretch; margin-top: 8px; font: 500 12px/1.3 system-ui, sans-serif; color: inherit; }
        label { display: flex; align-items: center; gap: 6px; opacity: 0.85; }
        input { width: 64px; padding: 3px 6px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
          border-radius: 6px; background: transparent; color: inherit; font: inherit; }
        output { margin-left: auto; font-weight: 700; font-variant-numeric: tabular-nums; }
      </style><label>To win $<input inputmode="decimal" placeholder="100" aria-label="Profit to win" /><output></output></label>`;
      const field = root.querySelector("input");
      field.value = toWin;
      field.addEventListener("input", () => {
        toWin = field.value;
        chrome.storage.local.set({ [TO_WIN]: toWin });
        quoteToWin(host);
      });
      for (const type of ["keydown", "keyup", "keypress"]) field.addEventListener(type, (e) => e.stopPropagation());
      // Sites that color each text element leave nothing to inherit; borrow the payout's color.
      host.style.color = getComputedStyle(colorFrom).color;
      anchor.after(host);
    }
    host.quote = { price, ctx };
    quoteToWin(host);
  }
  function quoteToWin(host) {
    const profit = parseFloat(host.shadowRoot.querySelector("input").value);
    const { price, ctx } = host.quote;
    const out = host.shadowRoot.querySelector("output");
    out.textContent = profit > 0 ? `risk $${OB.stakeToWin(profit, site, price, settings, ctx).toFixed(2)}` : "";
  }

  const hooks = {
    kalshi: {
      price: kalshiTicketPrice,
      ticket: () => tickets('//span[text()="Max payout" or text()="Payout"]', kalshiTicket),
    },
    novig: { ticket: () => tickets('//div[text()="Payout:"]', novigTicket) },
  }[site.id] || {};

  let ticketQueued = false;
  function queueTicket() {
    if (!hooks.ticket || ticketQueued) return;
    ticketQueued = true;
    requestAnimationFrame(() => {
      ticketQueued = false;
      hooks.ticket();
    });
  }

  function refresh() {
    for (const el of document.querySelectorAll(`[${ATTR}]`)) evaluate(el);
  }

  // ------------------------------------------------------------------------------------------

  function onText(node) {
    const v = node.nodeValue;
    let el = node.parentElement;
    if (!el) return;
    // "53" and a smaller "%" in separate elements: the price is the nearest ancestor holding both.
    if (/^\s*[%¢]\s*$/.test(v)) {
      for (let a = el, i = 0; a && i < 4; a = a.parentElement, i++) {
        if (OB.parse(visibleText(a), site.american)) {
          el = a;
          break;
        }
      }
    }
    if (v.length <= 20 && MAYBE.test(v)) return evaluate(el);
    // A digit changed inside a price we already tagged.
    const tagged = el.closest(`[${ATTR}]`);
    if (tagged) evaluate(tagged);
  }

  function scan(root) {
    if (root.nodeType === Node.TEXT_NODE) return onText(root);
    if (root.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(root.tagName)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) onText(n);
  }

  function onMutations(mutations) {
    for (const m of mutations) {
      if (m.type === "characterData") {
        onText(m.target);
        continue;
      }
      for (const n of m.addedNodes) scan(n);
      // A price element whose text node was swapped out or removed.
      if (m.removedNodes.length && m.target.hasAttribute?.(ATTR)) evaluate(m.target);
    }
    queueTicket();
  }

  function clear() {
    for (const el of document.querySelectorAll(`[${ATTR}]`)) el.removeAttribute(ATTR);
    for (const el of document.querySelectorAll(`[${STACK}]`)) el.removeAttribute(STACK);
    for (const el of document.querySelectorAll(`[${SLIP}]`)) el.removeAttribute(SLIP);
    for (const el of document.querySelectorAll("ob-towin")) el.remove();
  }

  function apply(next) {
    settings = next;
    const on = settings.enabled && settings.sites[site.id] !== false;
    observer?.disconnect();
    observer = null;
    clear();
    if (!on) return;
    scan(document.body);
    queueTicket();
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // Typing a stake changes an input's value, which mutations don't see.
  if (hooks.ticket) document.addEventListener("input", queueTicket, true);

  const load = () => chrome.storage.sync.get(null, (stored) => apply(OB.withDefaults(stored)));
  const ready = [];
  if (site.id === "kalshi") ready.push(cached(MAKER_CACHE, {}).then((m) => (makerFees = m)));
  if (site.id === "novig") ready.push(loadNovigRates());
  Promise.all(ready).then(load);
  chrome.storage.onChanged.addListener((_, area) => {
    if (area === "sync") load();
  });
})();
