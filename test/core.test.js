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

test("Robinhood Gold halves the commission", () => {
  assert.equal(show("25¢", "robinhood"), "+279"); // 1¢ cap + 0.38¢ exchange fee
  assert.equal(show("25¢", "robinhood", { ...OB.DEFAULTS, rhGold: true }), "+280"); // 0.94¢ + 0.38¢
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
