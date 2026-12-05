// OG: badges only on prices you can trade at (buttons and order book cells), not chance
// displays, chart legends or shared combos.
(globalThis.OddsboomSites ||= {}).og = () => ({
  price: (el) => (el.closest("button") || el.matches('[class*="_cell"]') ? null : ""),
});
