const test = require("node:test");
const assert = require("node:assert/strict");
const OB = require("../odds/core.js");

const site = (id) => OB.SITES.find((s) => s.id === id);
const noFees = { ...OB.DEFAULTS, fees: "off" };
const maker = { ...OB.DEFAULTS, fees: "maker" };
const show = (text, id, settings = OB.DEFAULTS, ctx) => {
  const parsed = OB.parse(text, site(id).american);
  return parsed && OB.label(parsed, settings, site(id), ctx);
};

test("prices convert to sportsbook odds", () => {
  assert.equal(show("60¢", "kalshi", noFees), "−150");
  assert.equal(show("YES 60¢", "kalshi", noFees), "−150");
  assert.equal(show("JAX - 40¢", "robinhood", noFees), "+150");
  assert.equal(show("62% chance", "kalshi", noFees), "−163");
  assert.equal(show("25%", "novig", { ...noFees, decimal: true }), "+300 · 4.00");
});

test("fees make the odds worse", () => {
  assert.equal(show("50¢", "kalshi"), "−107"); // 50¢ + 1.75¢ fee
  assert.equal(show("50%", "prophetx"), "−102"); // 2% of winnings
  assert.equal(show("+150", "prophetx", { ...noFees, american: false, implied: true }), "40%");
  assert.equal(show("45%", "fanatics"), "+113"); // flat 2¢ between 20¢ and 80¢
  assert.equal(show("30¢", "og"), "+218"); // 30¢ + 1.47¢
});

test("Polymarket US taker fee follows the volume tier", () => {
  assert.equal(show("70%", "polymarketus"), "−261"); // tier 1: 11%
  assert.equal(show("70%", "polymarketus", { ...OB.DEFAULTS, pmTier: "t4" }), "−250"); // 6.95%
  assert.equal(show("50%", "polymarketus", maker), "+100");
});

test("Robinhood charges 2¢ a contract", () => {
  assert.equal(show("40¢", "robinhood"), "+138"); // 2¢ a contract, as its slip shows
});

test("maker fees only where the venue charges them", () => {
  assert.equal(show("55¢", "kalshi", maker, { makerFees: true }), "−124"); // 0.0175 maker fee
  assert.equal(show("55¢", "kalshi", maker, { makerFees: false }), "−122");
  assert.equal(show("50%", "prophetx", maker), "−102"); // commission applies either way
  assert.equal(show("50%", "novig", maker, { novig: "live" }), "+100");
});

test("Novig charges takers 3% pregame and 6% live or on futures", () => {
  const at = (text) => ({ novig: OB.novigStatus(text) || "future" });
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("CFB·Today9:35 PMSASat50%DAL")), "−103");
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("12:00 PMTomorrowWAKE50%MIA")), "−103");
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("Q2 2:043rd & 14Texas Tech1748.5%")), "−106");
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("CFBTTU at UTAHLive50%$Payout")), "−106");
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("SB WinnerSF 49ersYes50%No")), "−106");
  assert.equal(show("50%", "novig", OB.DEFAULTS, at("MMA·Tomorrow2:20 PMY. Amosovvs.50%")), "+100");
});

test("Novig status lines", () => {
  for (const live of ["LiveQ2 08:57MIN", "Halftime", "Live2OT 00:16", "Live End 2nd", "2H 3:36", "1st 11:32PHI", "Live37'"]) {
    assert.equal(OB.novigStatus(live), "live", live);
  }
  assert.equal(OB.novigStatus("7:05 PM7:10 PMLiveAll"), null); // chart axis and the Live/All toggle
  assert.equal(OB.novigStatus("Live Orders2-1-0"), null);
  assert.equal(OB.novigStatus("Q2 2:04TTU17Today9:35 PMSAS"), "many");
});

test("Novig rates come from its fee config", () => {
  const config = {
    exchange: {
      live: { default: { takerFeeBps: 600 } },
      preGame: { default: { takerFeeBps: 300 }, marketTypeOverrides: { SUPER_BOWL_WINNER: { takerFeeBps: 600 } } },
    },
  };
  assert.deepEqual(OB.novigRates(config), { live: 0.06, pre: 0.03, future: 0.06, ufc: 0.03 });
  assert.equal(OB.novigRates({}), null);
});

test("order tickets show the site's own after-fee odds and fee", () => {
  // Kalshi: $100 at 92¢ pays $108.08.
  assert.equal(OB.slip(100, 108.08, 0.92, OB.DEFAULTS), "−1238 after fees · fee $0.57");
  assert.equal(OB.slip(0, 0, 0.92, OB.DEFAULTS), "");
});

test("stake to win a target profit includes the fee", () => {
  // Novig live at 58%: $146.68 pays $246.68.
  assert.equal(OB.stakeToWin(100, site("novig"), 0.58, OB.DEFAULTS, { novig: "live" }), 146.68);
  assert.equal(OB.stakeToWin(100, site("kalshi"), 0.5, noFees), 100);
  // Kalshi rounds each order's fee up to the cent: $182.75 at 63¢ pays $282.74, $182.76 pays $282.76.
  assert.equal(OB.stakeToWin(100, site("kalshi"), 0.63, OB.DEFAULTS), 182.76);
});

test("non-prices are ignored", () => {
  for (const text of ["3.5% APY", "(2%)", "-5.92%", "+$23.08 (2%)", "$0.21", "100%", "0¢", "Will at least 50% of flights be cancelled?"]) {
    assert.equal(OB.parse(text, true), null, text);
  }
  assert.equal(OB.parse("-110", false), null);
});

test("nothing is shown when it would repeat the site's own price", () => {
  assert.equal(show("40%", "novig", { ...noFees, american: false, implied: true }), "");
});

test("Polymarket US taker cost matches its ticket", () => {
  // $10 at 74¢ buys 13.13 contracts with a $0.28 fee; $24 buys 31.52 with $0.67 (tier 1).
  assert.equal(OB.takerCost(13.13, site("polymarketus"), 0.74, OB.DEFAULTS).toFixed(4), "9.9962");
  assert.equal(OB.takerCost(31.52, site("polymarketus"), 0.74, OB.DEFAULTS).toFixed(4), "23.9948");
  // Market orders pay the taker fee whatever the fee setting says.
  assert.equal(OB.takerCost(10, site("polymarketus"), 0.74, maker).toFixed(2), "7.61");
  assert.equal(OB.slip(23.9948, 31.52, 0.74, OB.DEFAULTS), "−319 after fees · fee $0.67");
});

test("ProphetX slip takes the 2% cut, rounded to the cent, out of its payout", () => {
  const px = site("prophetx");
  // $10 at −255 pays $13.92: $3.92 won, $0.08 cut. $10 at +101 pays $20.10, $0.20 cut.
  assert.equal(OB.slip(10, 13.92, null, OB.DEFAULTS, px), "−260 after fees · fee $0.08");
  assert.equal(OB.slip(10, 20.1, null, OB.DEFAULTS, px), "−101 after fees · fee $0.20");
  // $2.25 won is charged $0.05.
  assert.equal(OB.slip(10, 12.25, null, OB.DEFAULTS, px), "−455 after fees · fee $0.05");
  // $260.21 at −255 pays $362.25, $102.04 won, $100 after the cut.
  assert.equal(OB.stakeToWin(100, px, 255 / 355, OB.DEFAULTS), 260.21);
});

test("ProphetX percentages get the odds they stand for, only where you can trade", () => {
  require("../odds/sites/prophetx.js");
  const hooks = globalThis.OddsboomSites.prophetx({ OB, site: site("prophetx"), settings: () => OB.DEFAULTS });
  // An element inside data-slot `slot`, whose cell reads `cell`.
  const at = (slot, cell = "") => ({
    closest: (sel) => (slot && sel.includes(`[data-slot=${slot}]`) ? { textContent: cell } : null),
  });
  // 26.74% is +274 rounded.
  assert.equal(hooks.price(at("odds-button"), OB.parse("26.74%", true)), show("+274", "prophetx"));
  assert.equal(hooks.price(at(null), OB.parse("10%", true)), "");
  // My Trades: a fill's price is whole odds too (34.97% is +186); a group's average is taken as shown.
  assert.equal(hooks.price(at("trade-row-price", "34.97%"), OB.parse("34.97%", true)), show("+186", "prophetx"));
  assert.equal(hooks.price(at("trade-row-price", "68.55%Avg"), OB.parse("68.55%", true)), show("68.55%", "prophetx"));
});

test("Fanatics and Crypto.com slips add the fee on top of the contracts' cost", () => {
  const slipFor = (id, contracts, p) => OB.slip(OB.takerCost(contracts, site(id), p, OB.DEFAULTS), contracts, p, OB.DEFAULTS);
  // Fanatics: $100 at 56% shows $178.57; the 2¢ a contract fee, $3.57, rounds up to $3.58.
  assert.equal(slipFor("fanatics", 178.57, 0.56), "−138 after fees · fee $3.58");
  // $250 at 75% buys 333.30 contracts.
  assert.equal(slipFor("fanatics", 333.3, 0.75), "−335 after fees · fee $6.67");
  // Crypto.com: 37 contracts at 59¢ cost $21.83 plus 7%·p(1−p).
  assert.equal(slipFor("cryptocom", 37, 0.59), "−154 after fees · fee $0.63");
});

test("Novig UFC fights are free pregame even when the league name runs into other text", () => {
  assert.equal(OB.novigStatus("Sat10:00 AMR. Bryczekvs.A. Daniyalbekov27.5%73.0%MMATraded:$58,632"), "ufc");
  assert.equal(OB.novigStatus("Sat10:00 AMEMMA RADUCANU27.5%"), "pre");
});

test("Novig's slip Take/Make toggle beats the fee setting", () => {
  assert.equal(show("50%", "novig", OB.DEFAULTS, { novig: "live", order: "maker" }), "+100");
  assert.equal(show("50%", "novig", maker, { novig: "live", order: "taker" }), "−106");
});

test("ProphetX tiers pay back part of the 2% cut", () => {
  const gold = { ...OB.DEFAULTS, pxTier: "gold" };
  assert.equal(OB.allIn(site("prophetx"), 0.5, gold), 1 / (1 + 0.983)); // 1.7% net
  // $10 at +101 pays $20.10: a $0.20 cut, 15% of it paid back.
  assert.equal(OB.slip(10, 20.1, 0.4975, gold, site("prophetx")), "−101 after fees · fee $0.17");
});

test("no ticket readout without an odds format, and huge To-win amounts stay fast", () => {
  const none = { ...OB.DEFAULTS, american: false };
  assert.equal(OB.slip(100, 154.71, 0.63, none, site("kalshi")), "");
  const t = performance.now();
  assert.ok(OB.stakeToWin(1e14, site("kalshi"), 0.5, OB.DEFAULTS) > 1e14);
  assert.ok(performance.now() - t < 50);
});
