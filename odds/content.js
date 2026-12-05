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

  // --- Site modules (odds/sites/*.js) ------------------------------------------------------

  const DAY = 864e5;
  const cached = (key, fallback) =>
    new Promise((ok) => chrome.storage.local.get(key, (s) => ok(s[key] || fallback)));
  const money = (s) => parseFloat((s || "").replace(/[$,\s]/g, ""));

  // Each ticket on the page: its payout label (XPath) and a reader returning the row to put the
  // To-win box after and the payout element, plus, when the ticket gets a readout, the stake, the
  // listed price and its element, payout (the payout text, when the element holds none), order
  // ("taker" for market orders, whatever the fee setting) and toWin: false to skip the box.
  function tickets(xpath, read) {
    const found = document.evaluate(xpath, document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < found.snapshotLength; i++) {
      const t = read(found.snapshotItem(i));
      if (!t?.value) continue;
      const quoted = t.order && settings.fees !== "off" ? { ...settings, fees: t.order } : settings;
      const text = settings.fees === "off" ? "" : OB.slip(t.stake, money(t.payout ?? t.value.textContent), t.price, quoted, site);
      if (text) t.value.setAttribute(SLIP, text);
      else t.value.removeAttribute(SLIP);
      const box = t.row?.nextElementSibling;
      if (t.price && t.toWin !== false) toWinBox(t.row, t.price, feeContext?.(t.priceEl), t.value, quoted);
      else if (box?.tagName === "OB-TOWIN") box.remove();
    }
  }

  // A module returns any of: ready (promise to await before the first scan), context(el) (fee
  // context for a price), price(el, parsed) (badge text, "" for none, null for the default) and
  // ticket() (order tickets).
  const hooks =
    globalThis.OddsboomSites?.[site.id]?.({
      OB, site, ATTR, DAY, money, cached, tickets, refresh: () => refresh(), settings: () => settings,
    }) || {};
  const feeContext = hooks.context;

  // "To win $" box under a ticket: the stake that wins a target profit at the ticket's price,
  // fees included. Shadow DOM keeps the site's styles and keyboard shortcuts out.
  const TO_WIN = "toWin";
  let toWin = "";
  cached(TO_WIN, "").then((v) => (toWin = v));
  function toWinBox(anchor, price, ctx, colorFrom, quoted) {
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
    host.quote = { price, ctx, quoted };
    quoteToWin(host);
  }
  function quoteToWin(host) {
    const profit = parseFloat(host.shadowRoot.querySelector("input").value);
    const { price, ctx, quoted } = host.quote;
    const out = host.shadowRoot.querySelector("output");
    out.textContent = profit > 0 ? `risk $${OB.stakeToWin(profit, site, price, quoted, ctx).toFixed(2)}` : "";
  }

  let on = false;
  let ticketQueued = false;
  function queueTicket() {
    if (!on || !hooks.ticket || ticketQueued) return;
    ticketQueued = true;
    requestAnimationFrame(() => {
      ticketQueued = false;
      if (on) hooks.ticket();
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
    on = settings.enabled && settings.sites[site.id] !== false;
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
  // Sites write the new payout into their own inputs a moment later, so look again then.
  if (hooks.ticket) {
    document.addEventListener("input", () => {
      queueTicket();
      setTimeout(queueTicket, 250);
    }, true);
  }

  const load = () => chrome.storage.sync.get(null, (stored) => apply(OB.withDefaults(stored)));
  Promise.resolve(hooks.ready).then(load);
  chrome.storage.onChanged.addListener((_, area) => {
    if (area === "sync") load();
  });
})();
