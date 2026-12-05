// Pure odds logic shared by the content script, popup and tests.
(function (root) {
  const pq = (p) => p * (1 - p);

  // Polymarket US taker rate by 30-day taker volume (docs.polymarket.us/fees, from 2026-11-25).
  const PM_TIERS = {
    t1: { rate: 0.11, label: "Under $10k" },
    t2: { rate: 0.1, label: "$10k–$50k" },
    t3: { rate: 0.09, label: "$50k–$250k" },
    t4: { rate: 0.0695, label: "Over $250k or API" },
  };

  // ProphetX Tiers pay back a share of last month's fees (prophethelp.zendesk.com, from 2026-12-01).
  const PX_TIERS = {
    starter: { back: 0, label: "Starter" },
    bronze: { back: 0.05, label: "Bronze" },
    silver: { back: 0.1, label: "Silver" },
    gold: { back: 0.15, label: "Gold" },
    ruby: { back: 0.2, label: "Ruby" },
    sapphire: { back: 0.25, label: "Sapphire" },
    diamond: { back: 0.3, label: "Diamond" },
    prophet: { back: 0.35, label: "Prophet" },
  };

  // Fanatics Markets "Total Trading Fee" per contract (fanaticsmarkets.com/legal/fcm-fee-disclosure).
  function fanaticsFee(p) {
    if (p <= 0.04) return 0.34 * p;
    if (p < 0.2) return 0.0136 + (p - 0.04) * 0.04;
    if (p <= 0.8) return 0.02;
    if (p <= 0.96) return 0.02 - (p - 0.8) * 0.04;
    if (p <= 0.99) return 0.00756 - (p - 0.961) * 0.04;
    return 0.00576 - (p - 0.991) * 0.64;
  }

  // Novig default rates; odds/sites/novig.js replaces them with api.novig.us/nbx/v1/fees/config.
  const NOVIG_RATES = { live: 0.06, pre: 0.03, future: 0.06, ufc: 0 };

  // fee(p, x) is the fee per $1 contract at price p. x.mode is "taker" or "maker"; site modules' context() adds
  // page context (x.makerFees on Kalshi, x.novig and the slip's x.order on Novig) and settings (x.pmTier).
  // cut instead is the share of winnings the venue keeps, less back(settings) paid back later.
  const SITES = [
    {
      id: "kalshi",
      label: "Kalshi",
      host: /(^|\.)kalshi\.com$/,
      fee: (p, x) => (x.mode === "maker" ? (x.makerFees ? 0.0175 : 0) : 0.07) * pq(p),
      feeNote: "taker 7%·p(1−p); maker 1.75% on some series",
      round: "ceil",
    },
    {
      id: "polymarketus",
      label: "Polymarket US",
      host: /(^|\.)polymarket\.us$/,
      fee: (p, x) => (x.mode === "maker" ? 0 : (PM_TIERS[x.pmTier] || PM_TIERS.t1).rate) * pq(p),
      feeNote: "taker 6.95–11%·p(1−p) by volume; maker free",
      round: "even",
    },
    {
      id: "novig",
      label: "Novig",
      host: /(^|\.)novig\.com$/,
      fee: (p, x) => ((x.order || x.mode) === "maker" ? 0 : (x.rates || NOVIG_RATES)[x.novig || "pre"]) * pq(p),
      feeNote: "taker 3% pregame, 6% live and futures; maker free",
      american: true,
    },
    {
      id: "prophetx",
      label: "ProphetX",
      host: /(^|\.)prophetx\.co$/,
      cut: 0.02,
      back: (s) => (PX_TIERS[s.pxTier] || PX_TIERS.starter).back,
      feeNote: "2% of winnings, less your tier's fees back",
      american: true,
    },
    {
      id: "robinhood",
      label: "Robinhood",
      host: /(^|\.)robinhood\.com$/,
      path: /\/prediction-markets/,
      // Commission and exchange fee, 2¢ a contract on its web slip at any price.
      fee: () => 0.02,
      feeNote: "2¢ a contract",
      round: "ceil",
    },
    {
      id: "fanatics",
      label: "Fanatics Markets",
      host: /(^|\.)fanaticsmarkets\.com$/,
      fee: fanaticsFee,
      feeNote: "up to 2¢ a contract",
      round: "ceil",
    },
    {
      id: "cryptocom",
      label: "Crypto.com",
      host: /^web\.crypto\.com$/,
      path: /\/predict/,
      fee: (p, x) => (x.mode === "maker" ? 0.0175 : 0.07) * pq(p),
      feeNote: "taker 7%·p(1−p); maker 1.75%",
    },
    {
      id: "og",
      label: "OG",
      host: /(^|\.)og\.com$/,
      fee: (p, x) => (x.mode === "maker" ? 0.0175 : 0.07) * pq(p),
      feeNote: "taker 7%·p(1−p); maker 1.75%",
    },
    { id: "onyx", label: "Onyx Odds", host: /(^|\.)onyxodds\.com$/, feeNote: "none published" },
    { id: "polymarket", label: "Polymarket", host: /(^|\.)polymarket\.com$/, feeNote: "not included" },
  ];

  const DEFAULTS = {
    enabled: true,
    american: true,
    decimal: false,
    implied: false,
    fees: "taker", // "taker" | "maker" | "off"
    pmTier: "t1",
    pxTier: "starter",
    sites: Object.fromEntries(SITES.map((s) => [s.id, true])),
  };

  const withDefaults = (stored) => ({ ...DEFAULTS, ...stored, sites: { ...DEFAULTS.sites, ...stored.sites } });

  const siteFor = (hostname) => SITES.find((s) => s.host.test(hostname)) || null;

  // All-in price of a contract at p: what you pay per $1 of payout after fees.
  function allIn(site, p, settings, ctx = {}) {
    if (!site || settings.fees === "off") return p;
    if (site.cut) return 1 / (1 + (1 - site.cut * (1 - (site.back?.(settings) || 0))) * (1 / p - 1));
    if (!site.fee) return p;
    return p + site.fee(p, { ...ctx, mode: settings.fees, pmTier: settings.pmTier });
  }

  // A price must be the whole text of its element (optionally "Yes 55¢", "JAX - 40¢" or
  // "55% chance"), so "3.5% APY", "(2%)" and "-5.92%" never match.
  const PRICE_RE = /^(?:(?:yes|no|[A-Z]{2,5}\s+-)\s*)?(\d{1,2}(?:\.\d+)?)\s?([%¢])(?:\s+chance)?$/i;
  const AMERICAN_RE = /^([+-])(\d{3,5})$/;

  function parse(text, allowAmerican) {
    const s = text.replace(/[   ]/g, " ").replace(/−/g, "-").trim();
    if (s.length > 20) return null;
    let m = PRICE_RE.exec(s);
    if (m) {
      const p = parseFloat(m[1]) / 100;
      return p > 0 && p < 1 ? { p, src: m[2] === "%" ? "pct" : "cents" } : null;
    }
    if (allowAmerican && (m = AMERICAN_RE.exec(s))) {
      const n = parseInt(m[2], 10);
      if (n < 100) return null;
      return { p: m[1] === "-" ? n / (n + 100) : 100 / (n + 100), src: "american" };
    }
    return null;
  }

  function toAmerican(p) {
    const a = p > 0.5 ? -Math.round((100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p);
    return a > 0 ? `+${a}` : `−${-a}`;
  }
  const toDecimal = (p) => (1 / p).toFixed(2);
  const toImplied = (p) => `${+(p * 100).toFixed(1)}%`;

  // Odds for an all-in price in the formats the user picked.
  function formats(p, settings) {
    const out = [];
    if (settings.american) out.push(toAmerican(p));
    if (settings.decimal) out.push(toDecimal(p));
    if (settings.implied) out.push(toImplied(p));
    return out.join(" · ");
  }

  // Badge text for a parsed price, or "" when nothing differs from what the site shows.
  function label(parsed, settings, site, ctx = {}) {
    const p = allIn(site, parsed.p, settings, ctx);
    const changed = p !== parsed.p;
    const out = [];
    if (settings.american && (changed || parsed.src !== "american")) out.push(toAmerican(p));
    if (settings.decimal) out.push(toDecimal(p));
    if (settings.implied && (changed || parsed.src === "american")) out.push(toImplied(p));
    return out.join(" · ");
  }

  // Order ticket readout from the site's own stake and payout (its fees and rounding included).
  // price is the contract's listed price when known, for the fee in dollars. Venues with a cut
  // show the payout before it and round the cut to the cent; tier fees back come off that.
  function slip(stake, payout, price, settings, site) {
    if (!(stake > 0) || !(payout > stake)) return "";
    const cut = site?.cut ? cents(site.cut * (payout - stake)) * (1 - (site.back?.(settings) || 0)) : 0;
    const odds = formats(stake / (payout - cut), settings);
    if (!odds) return "";
    const fee = cut || (price ? stake - payout * price : 0);
    return fee >= 0.005 ? `${odds} after fees · fee $${fee.toFixed(2)}` : odds;
  }

  const cents = (x) => Math.round(x * 100 + Number.EPSILON * 100) / 100;
  const ceilCents = (x) => Math.ceil(x * 100 - 1e-6) / 100;
  // Round half to even, to the cent.
  function evenCents(x) {
    const c = x * 100;
    const f = Math.floor(c);
    const d = c - f;
    return (Math.abs(d - 0.5) < 1e-9 ? (f % 2 ? f + 1 : f) : Math.round(c)) / 100;
  }
  const ROUND = { ceil: ceilCents, even: evenCents };

  // What `contracts` cost at listed price p as a taker, the fee rounded the venue's way.
  const takerCost = (contracts, site, p, settings) =>
    contracts * p + (ROUND[site.round] || cents)(contracts * (allIn(site, p, { ...settings, fees: "taker" }) - p));

  // Stake that wins `profit` at listed price p after fees. Venues that round each order's fee to
  // the cent (site.round) buy whole hundredths of a contract, so search those for the first count
  // whose payout clears the profit; others use the exact price, rounded up to the cent.
  function stakeToWin(profit, site, p, settings, ctx) {
    const q = allIn(site, p, settings, ctx);
    const exact = ceilCents((profit * q) / (1 - q));
    const round = settings.fees !== "off" && site?.fee && ROUND[site.round];
    if (!round || profit / (1 - q) > 1e9) return exact;
    const perContract = q - p;
    const cost = (c) => c * p + round(perContract * c);
    for (let c = Math.floor((profit / (1 - q)) * 100) / 100 - 0.05; c < profit / (1 - q) + 1; c = cents(c + 0.01)) {
      if (c - cost(c) >= profit - 1e-9) return ceilCents(cost(c));
    }
    return exact;
  }

  // Kalshi series ticker from a market link or path, e.g. /markets/kxnflgame/... -> KXNFLGAME.
  const kalshiSeries = (href) => (/\/markets\/([a-z0-9-]+)/i.exec(href) || [])[1]?.toUpperCase() || null;

  // Novig event status lines: "LiveQ2 08:57", "Q2 2:04", "Halftime", "2H 3:36", "End 2nd", "Live37'",
  // "CFB • TTU at UTAH • Live" (live) or "Today9:35 PM", "12:00 PMTomorrow", "Starts in 45m"
  // (pregame). One regex so "Live Q2 08:57" counts once. Chart axes ("7:05 PM") have no day word.
  const CLOCK = String.raw`(?:(?:Q[1-4]|[1-4]H|\d?OT|P[1-3]|[1-9](?:st|nd|rd|th))\s?\d{1,2}:\d{2}|Halftime|End\s?\d(?:st|nd|rd|th)|(?:Top|Bot|Mid)\s?\d|\d{1,3}'(?:\+\d+)?)`;
  const NOVIG_LIVE = new RegExp(String.raw`Live(?=\s*(?:\d|[A-Z]{1,3}\d|Half|End|Top|Bot|Mid|$))\s*${CLOCK}?|${CLOCK}`, "g");
  const DAY = "(?:Today|Tomorrow|Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
  const NOVIG_PRE = new RegExp(String.raw`${DAY}\w*\s*\d{1,2}:\d{2}\s?[AP]M|\d{1,2}:\d{2}\s?[AP]M\s*${DAY}|Starts in`, "g");

  // Status of the one event in `text`: null if it has no status line, "many" if several events.
  // UFC fights (Novig's "MMA") are free pregame.
  function novigStatus(text) {
    const live = (text.match(NOVIG_LIVE) || []).length;
    const markers = live + (text.match(NOVIG_PRE) || []).length;
    if (markers === 0) return null;
    if (markers > 1) return "many";
    return live === 1 ? "live" : /(?<![A-Z])MMA(?![a-z])|UFC/.test(text) ? "ufc" : "pre";
  }

  // Rates from Novig's fee config: game lines live/pregame, and futures (pregame overrides).
  function novigRates(config) {
    const ex = config?.exchange;
    const bps = (o) => (typeof o?.takerFeeBps === "number" ? o.takerFeeBps / 1e4 : null);
    const live = bps(ex?.live?.default);
    const pre = bps(ex?.preGame?.default);
    const future = bps(ex?.preGame?.marketTypeOverrides?.SUPER_BOWL_WINNER) ?? live;
    const ufc = bps(ex?.preGame?.leagueMarketTypeOverrides?.UFC?.WINNER) ?? pre;
    return live === null || pre === null ? null : { live, pre, future, ufc };
  }

  const api = {
    SITES, DEFAULTS, PM_TIERS, PX_TIERS, NOVIG_RATES, withDefaults, siteFor, allIn, parse, label, formats, slip,
    stakeToWin, takerCost, toAmerican, toDecimal, toImplied, kalshiSeries, novigStatus, novigRates, fanaticsFee,
  };
  if (typeof module !== "undefined") module.exports = api;
  root.Oddsboom = api;
})(globalThis);
